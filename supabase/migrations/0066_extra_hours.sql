-- ADITH extra hours (21 Dec, Samuel).
-- Official check-in is ONCE per day per company: pay is calculated from
-- that official session (daily_reports checked_in_at -> checked_out_at).
-- After official checkout, working again the same day is "Extra hours":
-- not an official check-in, not paid hourly, tracked separately in
-- extra_hours_sessions for a possible bonus/award. Extra hours never
-- touch daily_reports, so the official times and report stay untouched,
-- and payroll/attendance views that read daily_reports exclude them.
-- Founders stay exempt from official department check-in (is_founder,
-- 0053); they may still run extra hours voluntarily.

create table if not exists public.extra_hours_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  report_date date not null default (now() at time zone 'Africa/Lagos')::date,
  focus text check (char_length(focus) <= 300),
  note text check (char_length(note) <= 8000),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
-- One running extra-hours session per person.
create unique index if not exists extra_hours_one_open
  on public.extra_hours_sessions (user_id) where ended_at is null;
create index if not exists extra_hours_company_date
  on public.extra_hours_sessions (company_id, report_date desc, started_at desc);
create index if not exists extra_hours_user_date
  on public.extra_hours_sessions (user_id, report_date desc);
alter table public.extra_hours_sessions enable row level security;
drop policy if exists extra_hours_read on public.extra_hours_sessions;
create policy extra_hours_read on public.extra_hours_sessions for select to authenticated
  using (user_id = auth.uid() or public.is_hq()
         or public.can_approve(company_id)
         or (department_id is not null and public.is_department_admin(department_id)));
-- No direct write policies: sessions start/stop through the RPCs below.
drop trigger if exists guard_founder_readonly on public.extra_hours_sessions;
create trigger guard_founder_readonly before insert or update or delete
  on public.extra_hours_sessions for each row
  execute function public.guard_founder_readonly('company');

-- Presence flag: non-null means the person is in extra hours right now,
-- so every presence view can label it instead of an official check-in.
alter table public.office_presence
  add column if not exists extra_hours_started_at timestamptz;

-- Core start/stop, shared by the department, office-floor and MCP paths.
-- Internal only: callable from the security-definer RPCs, not directly.
create or replace function public.extra_hours_start(p_uid uuid, p_company uuid,
  p_department uuid default null, p_focus text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid; today date := (now() at time zone 'Africa/Lagos')::date; rep record;
begin
  if exists (select 1 from public.extra_hours_sessions
             where user_id = p_uid and ended_at is null) then
    raise exception 'Extra hours are already running. Stop them before starting again.';
  end if;
  select checked_in_at, checked_out_at into rep from public.daily_reports
   where user_id = p_uid and company_id = p_company and report_date = today;
  if found and rep.checked_in_at is not null and rep.checked_out_at is null then
    raise exception 'You are still officially checked in. Check out first; extra hours start after official checkout.';
  end if;
  if not (found and rep.checked_out_at is not null) and not public.is_founder(p_uid) then
    raise exception 'Check in officially first. Extra hours are for working again after official checkout.';
  end if;
  insert into public.extra_hours_sessions (user_id, company_id, department_id, report_date, focus)
  values (p_uid, p_company, p_department, today, left(nullif(btrim(coalesce(p_focus, '')), ''), 300))
  returning id into sid;
  insert into public.office_presence
    (user_id, company_id, department_id, status, focus, checked_in_at,
     planned_from, planned_until, checked_out_at, extra_hours_started_at, last_seen_at, updated_at)
  values (p_uid, p_company, p_department, 'online',
          left(nullif(btrim(coalesce(p_focus, '')), ''), 300), null, null, null, null, now(), now(), now())
  on conflict (user_id) do update set
    company_id = excluded.company_id,
    department_id = coalesce(excluded.department_id, public.office_presence.department_id),
    status = 'online',
    focus = coalesce(excluded.focus, public.office_presence.focus),
    planned_from = null, planned_until = null, checked_out_at = null,
    extra_hours_started_at = now(), last_seen_at = now(), updated_at = now();
  return sid;
end $$;

create or replace function public.extra_hours_stop(p_uid uuid, p_note text default null)
returns table(session_id uuid, minutes int)
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select * into s from public.extra_hours_sessions
   where user_id = p_uid and ended_at is null for update;
  if not found then
    raise exception 'No extra hours are running.';
  end if;
  update public.extra_hours_sessions set ended_at = now(), updated_at = now(),
    note = case when nullif(btrim(coalesce(p_note, '')), '') is null then note
                when note is null then left(btrim(p_note), 8000)
                else left(note || E'\n' || btrim(p_note), 8000) end
   where id = s.id;
  update public.office_presence set status = 'offline', focus = null,
    extra_hours_started_at = null, checked_out_at = now(),
    last_seen_at = now(), updated_at = now()
   where user_id = p_uid;
  return query select s.id, greatest(0, round(extract(epoch from (now() - s.started_at)) / 60))::int;
end $$;

revoke all on function public.extra_hours_start(uuid, uuid, uuid, text),
  public.extra_hours_stop(uuid, text) from public, anon, authenticated;

-- Department office: start/stop extra hours in your department.
create or replace function public.dept_start_extra_hours(p_department uuid, p_focus text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id into cid from public.departments where id = p_department;
  if cid is null then raise exception 'Department not found.'; end if;
  if not public.is_department_member(p_department)
     and not public.is_company_admin(cid) and not public.is_founder() then
    raise exception 'You can only start extra hours in a department you belong to.' using errcode = '42501';
  end if;
  perform public.extra_hours_start(auth.uid(), cid, p_department, p_focus);
  perform public.log_event('office.extra_hours_start', 'department', p_department::text, cid, '{}'::jsonb);
end $$;

create or replace function public.dept_stop_extra_hours(p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid; dept uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id, department_id into cid, dept from public.extra_hours_sessions
   where user_id = auth.uid() and ended_at is null;
  perform public.extra_hours_stop(auth.uid(), p_note);
  perform public.log_event('office.extra_hours_stop', 'department', coalesce(dept::text, ''), cid, '{}'::jsonb);
end $$;

-- Office floor quick status: same model without a department.
create or replace function public.start_extra_hours(p_company uuid, p_focus text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not public.is_staff(p_company) then
    raise exception 'You are not staff of this company.' using errcode = '42501';
  end if;
  perform public.extra_hours_start(auth.uid(), p_company, null, p_focus);
  perform public.log_event('office.extra_hours_start', 'company', p_company::text, p_company, '{}'::jsonb);
end $$;

create or replace function public.stop_extra_hours(p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id into cid from public.extra_hours_sessions
   where user_id = auth.uid() and ended_at is null;
  perform public.extra_hours_stop(auth.uid(), p_note);
  perform public.log_event('office.extra_hours_stop', 'company', coalesce(cid::text, ''), cid, '{}'::jsonb);
end $$;

revoke all on function public.dept_start_extra_hours(uuid, text),
  public.dept_stop_extra_hours(text), public.start_extra_hours(uuid, text),
  public.stop_extra_hours(text) from public, anon;
grant execute on function public.dept_start_extra_hours(uuid, text),
  public.dept_stop_extra_hours(text), public.start_extra_hours(uuid, text),
  public.stop_extra_hours(text) to authenticated;

-- Official department check-in: once per day. A second official check-in
-- after checkout is refused and pointed at extra hours; re-checking-in
-- during the open official session only updates focus/planned stay and
-- keeps the first official checked_in_at.
create or replace function public.dept_check_in(
  p_department uuid, p_from timestamptz, p_until timestamptz,
  p_focus text default null, p_status text default 'online')
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid; today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id into cid from public.departments where id = p_department;
  if cid is null then raise exception 'Department not found.'; end if;
  if not public.is_department_member(p_department)
     and not public.is_company_admin(cid) then
    raise exception 'You can only check in to a department you belong to.' using errcode = '42501';
  end if;
  if p_status not in ('online','busy','break') then
    raise exception 'Choose online, busy or break.';
  end if;
  if p_from is null or p_until is null or p_until <= p_from then
    raise exception 'State how long you will stay: from time must be before to time.';
  end if;
  if p_until - p_from > interval '24 hours' then
    raise exception 'A planned stay cannot be longer than 24 hours.';
  end if;
  if exists (select 1 from public.extra_hours_sessions
             where user_id = auth.uid() and ended_at is null) then
    raise exception 'Extra hours are running. Stop them first.';
  end if;
  if exists (select 1 from public.daily_reports
             where user_id = auth.uid() and company_id = cid
               and report_date = today and checked_out_at is not null) then
    raise exception 'Official check-in is once per day and you have checked out. Use Start extra hours instead — extra hours are tracked separately and are not paid hourly.';
  end if;
  insert into public.office_presence
    (user_id, company_id, department_id, status, focus, checked_in_at,
     planned_from, planned_until, checked_out_at, extra_hours_started_at, last_seen_at, updated_at)
  values (auth.uid(), cid, p_department, p_status::public.presence_status,
          nullif(trim(coalesce(p_focus, '')), ''), now(), p_from, p_until, null, null, now(), now())
  on conflict (user_id) do update set
    company_id = excluded.company_id, department_id = excluded.department_id,
    status = excluded.status,
    focus = coalesce(excluded.focus, public.office_presence.focus),
    checked_in_at = case
      when public.office_presence.status <> 'offline'
       and public.office_presence.checked_in_at is not null
       and (public.office_presence.checked_in_at at time zone 'Africa/Lagos')::date = today
      then public.office_presence.checked_in_at else excluded.checked_in_at end,
    planned_from = excluded.planned_from,
    planned_until = excluded.planned_until, checked_out_at = null,
    extra_hours_started_at = null, last_seen_at = now(), updated_at = now();
  insert into public.daily_reports
    (user_id, company_id, department_id, report_date, focus, checked_in_at,
     planned_from, planned_until, updated_at)
  values (auth.uid(), cid, p_department, today,
          nullif(trim(coalesce(p_focus, '')), ''), now(), p_from, p_until, now())
  on conflict (user_id, company_id, report_date) do update set
    department_id = excluded.department_id,
    focus = coalesce(excluded.focus, public.daily_reports.focus),
    checked_in_at = coalesce(public.daily_reports.checked_in_at, excluded.checked_in_at),
    planned_from = excluded.planned_from, planned_until = excluded.planned_until,
    updated_at = now();
  perform public.log_event('office.check_in', 'department', p_department::text, cid,
    jsonb_build_object('planned_from', p_from, 'planned_until', p_until));
end $$;

-- Official checkout closes the official session once; a repeat call (or a
-- call while extra hours run) never moves the official checked_out_at.
create or replace function public.dept_check_out()
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid; dept uuid; today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if exists (select 1 from public.extra_hours_sessions
             where user_id = auth.uid() and ended_at is null) then
    perform public.dept_stop_extra_hours();
    return;
  end if;
  select company_id, department_id into cid, dept
    from public.office_presence where user_id = auth.uid();
  update public.office_presence set status = 'offline', checked_out_at = now(),
    extra_hours_started_at = null, last_seen_at = now(), updated_at = now()
   where user_id = auth.uid();
  update public.daily_reports set checked_out_at = now(), updated_at = now()
   where user_id = auth.uid() and report_date = today and checked_out_at is null
     and (cid is null or company_id = cid);
  perform public.log_event('office.check_out', 'department', coalesce(dept::text, ''), cid, '{}'::jsonb);
end $$;

-- Presence by department, now labelling extra hours.
drop function if exists public.department_presence(uuid);
create function public.department_presence(cid uuid default null)
returns table(user_id uuid, name text, company_id uuid, department_id uuid,
              department_name text, status text, focus text,
              checked_in_at timestamptz, planned_from timestamptz,
              planned_until timestamptz, is_founder boolean,
              extra_hours_started_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.user_id,
         coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1), 'Colleague'),
         p.company_id, p.department_id, d.name, p.status::text, p.focus,
         p.checked_in_at, p.planned_from, p.planned_until,
         public.is_founder(p.user_id), p.extra_hours_started_at
  from public.office_presence p
  join public.profiles pr on pr.id = p.user_id
  left join public.departments d on d.id = p.department_id
  where (cid is null or p.company_id = cid)
    and (public.is_hq() or (cid is not null and public.is_staff(cid))
         or (p.company_id is not null and public.is_staff(p.company_id)));
$$;
revoke all on function public.department_presence(uuid) from public, anon;
grant execute on function public.department_presence(uuid) to authenticated;

-- MCP: check_in after official checkout starts extra hours instead of a
-- second official session; check_out stops extra hours when they run.
create or replace function public.mcp_presence(p_hash text, p_company text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'company', x->>'name') from (
    select jsonb_build_object('name', public.mcp_name(pr.user_id), 'mine', pr.user_id = a.o_uid,
      'company', c.slug, 'department', (select d.name from public.departments d where d.id = pr.department_id),
      'status', pr.status, 'focus', pr.focus, 'checked_in_at', pr.checked_in_at,
      'planned_from', pr.planned_from, 'planned_until', pr.planned_until,
      'extra_hours', pr.extra_hours_started_at is not null,
      'extra_hours_started_at', pr.extra_hours_started_at,
      'checked_out_at', pr.checked_out_at, 'last_seen_at', pr.last_seen_at) as x
    from public.office_presence pr join public.companies c on c.id = pr.company_id
    where pr.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
    limit 200) q), '[]'::jsonb);
end $$;

create or replace function public.mcp_check_in(p_hash text, p_company text default null, p_department text default null,
  p_focus text default null, p_planned_until timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; did uuid; today date := (now() at time zone 'Africa/Lagos')::date; rep record;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  cid := public.mcp_company_id(a.o_uid, a.o_restrict, p_company);
  if not (exists (select 1 from public.memberships m where m.user_id = a.o_uid and m.company_id = cid
                  and m.role in ('company_admin','manager','member'))
          or (public.mcp_is_hq(a.o_uid) and a.o_restrict = cid)) then
    raise exception 'you are not staff of this company, so you cannot check in here'; end if;
  if p_department is not null then
    select d.id into did from public.departments d where d.company_id = cid
      and (d.slug = p_department or lower(d.name) = lower(p_department) or d.slug like lower(p_department) || '-%' or lower(d.name) like lower(p_department) || ' %')
      order by length(d.name) limit 1;
    if did is null then raise exception 'department not found in this company'; end if;
  end if;
  if exists (select 1 from public.extra_hours_sessions
             where user_id = a.o_uid and ended_at is null) then
    return jsonb_build_object('checked_in', false, 'extra_hours', true,
      'message', 'Extra hours are already running; this is not an official check-in and is not paid hourly.',
      'company', (select slug from public.companies where id = cid), 'at', now());
  end if;
  select checked_in_at, checked_out_at into rep from public.daily_reports
   where user_id = a.o_uid and company_id = cid and report_date = today;
  if found and rep.checked_out_at is not null then
    perform public.extra_hours_start(a.o_uid, cid, did, p_focus);
    return jsonb_build_object('checked_in', false, 'extra_hours', true,
      'message', 'Official check-in is once per day and is already checked out, so extra hours were started instead. Extra hours are tracked separately for a possible bonus/award and are not paid hourly.',
      'company', (select slug from public.companies where id = cid),
      'department', (select name from public.departments where id = did), 'at', now());
  end if;
  insert into public.office_presence (user_id, company_id, department_id, status, focus,
      checked_in_at, planned_from, planned_until, checked_out_at, extra_hours_started_at, last_seen_at, updated_at)
  values (a.o_uid, cid, did, 'online', left(nullif(btrim(coalesce(p_focus,'')),''), 300),
      now(), now(), p_planned_until, null, null, now(), now())
  on conflict (user_id) do update set company_id = excluded.company_id,
      department_id = coalesce(excluded.department_id, public.office_presence.department_id),
      status = 'online', focus = coalesce(excluded.focus, public.office_presence.focus),
      checked_in_at = case
        when public.office_presence.status <> 'offline'
         and public.office_presence.checked_in_at is not null
         and (public.office_presence.checked_in_at at time zone 'Africa/Lagos')::date = today
        then public.office_presence.checked_in_at else now() end,
      planned_from = coalesce(public.office_presence.planned_from, now()),
      planned_until = excluded.planned_until,
      checked_out_at = null, extra_hours_started_at = null, last_seen_at = now(), updated_at = now();
  insert into public.daily_reports (user_id, company_id, department_id, report_date, focus,
      checked_in_at, planned_from, planned_until, updated_at)
  values (a.o_uid, cid, did, today, left(nullif(btrim(coalesce(p_focus,'')),''), 1000), now(), now(), p_planned_until, now())
  on conflict (user_id, company_id, report_date) do update set
      department_id = coalesce(excluded.department_id, public.daily_reports.department_id),
      focus = coalesce(excluded.focus, public.daily_reports.focus),
      checked_in_at = coalesce(public.daily_reports.checked_in_at, excluded.checked_in_at),
      planned_from = coalesce(public.daily_reports.planned_from, excluded.planned_from),
      planned_until = excluded.planned_until, updated_at = now();
  return jsonb_build_object('checked_in', true, 'extra_hours', false,
    'company', (select slug from public.companies where id = cid),
    'department', (select name from public.departments where id = did), 'at', now());
end $$;

create or replace function public.mcp_check_out(p_hash text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; today date := (now() at time zone 'Africa/Lagos')::date; stopped record;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  select company_id into cid from public.office_presence where user_id = a.o_uid;
  if cid is not null and cid not in (select public.mcp_companies(a.o_uid, a.o_restrict)) then
    raise exception 'your current check-in is outside this token''s scope'; end if;
  if exists (select 1 from public.extra_hours_sessions
             where user_id = a.o_uid and ended_at is null) then
    select * into stopped from public.extra_hours_stop(a.o_uid, p_note);
    return jsonb_build_object('checked_out', false, 'extra_hours_stopped', true,
      'extra_hours_minutes', stopped.minutes,
      'message', 'Extra hours stopped. The official session and daily report were not changed.',
      'at', now());
  end if;
  update public.office_presence set status = 'offline', focus = null, checked_in_at = null,
      checked_out_at = now(), extra_hours_started_at = null, last_seen_at = now(), updated_at = now()
   where user_id = a.o_uid;
  if cid is not null then
    insert into public.daily_reports (user_id, company_id, report_date, accomplished, checked_out_at, updated_at)
    values (a.o_uid, cid, today, left(nullif(btrim(coalesce(p_note,'')),''), 8000), now(), now())
    on conflict (user_id, company_id, report_date) do update set
        accomplished = case
          when excluded.accomplished is null then public.daily_reports.accomplished
          when public.daily_reports.accomplished is null then excluded.accomplished
          when public.daily_reports.checked_out_at is not null
           and position(excluded.accomplished in public.daily_reports.accomplished) = 0
          then left(public.daily_reports.accomplished || E'\n' || excluded.accomplished, 8000)
          else excluded.accomplished end,
        checked_out_at = coalesce(public.daily_reports.checked_out_at, now()), updated_at = now();
  end if;
  return jsonb_build_object('checked_out', true, 'extra_hours_stopped', false, 'at', now());
end $$;
