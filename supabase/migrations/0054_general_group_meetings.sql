-- General group meetings: a meeting hosted by the general ADITH group (HQ)
-- instead of one company (Samuel, 21 Dec 2026, post-meeting list).
--
-- Model, in plain terms:
--   * scope = 'company' (every existing meeting, unchanged): company_id set,
--     that company's staff join, company admins/managers host.
--   * scope = 'general': company_id is null, the meeting belongs to the whole
--     ADITH group. Only HQ (group_owner/group_admin) can create one. Every
--     ADITH staff member (any company, plus HQ) can see it in their meetings
--     list and join it; clients/vendors cannot unless the host opens the link
--     wider (join_access signed_in/link, same switches as company meetings).
--     Hosts are the creator and HQ, so lock/waiting-room/end/reset keep
--     working through the same checks (can_approve(null) is HQ-only).
--   * Minutes live on the meeting row as before; action items keep working
--     with a null company. Quick decisions from the live bar are written into
--     the minutes for a general meeting (office_decisions stays per-company).
--
-- Additive only: one new column with a default, two NOT NULLs relaxed so a
-- general meeting can have no company, policies/RPCs widened for the new
-- scope. No existing row changes meaning; company meetings behave as before.

alter table public.meetings
  add column scope text not null default 'company' check (scope in ('company', 'general'));
alter table public.meetings alter column company_id drop not null;
alter table public.meetings
  add constraint meetings_scope_company check ((scope = 'general') = (company_id is null));
create index meetings_scope_starts on public.meetings (scope, starts_at desc);

alter table public.meeting_actions alter column company_id drop not null;

-- An action item always belongs to the company of its meeting (null for a
-- general group meeting); callers cannot choose otherwise.
create or replace function public.meeting_actions_set_company() returns trigger
language plpgsql security definer set search_path = '' as $$
declare found boolean;
begin
  select true, m.company_id into found, new.company_id
    from public.meetings m where m.id = new.meeting_id;
  if not coalesce(found, false) then raise exception 'unknown meeting'; end if;
  return new;
end $$;

-- Who may see / write a meeting row. Company meetings: unchanged. General
-- meetings: readable and documentable by any ADITH staff, created only by
-- HQ, deleted only by its creator or HQ.
drop policy meetings_read on public.meetings;
create policy meetings_read on public.meetings for select to authenticated
  using (public.is_staff(company_id) or (scope = 'general' and public.i_am_staff()));
drop policy meetings_add on public.meetings;
create policy meetings_add on public.meetings for insert to authenticated
  with check (created_by = auth.uid()
    and ((scope = 'company' and public.is_staff(company_id))
      or (scope = 'general' and public.is_hq())));
drop policy meetings_edit on public.meetings;
create policy meetings_edit on public.meetings for update to authenticated
  using (public.is_staff(company_id) or (scope = 'general' and public.i_am_staff()))
  with check (public.is_staff(company_id) or (scope = 'general' and public.i_am_staff()));
drop policy meetings_remove on public.meetings;
create policy meetings_remove on public.meetings for delete to authenticated
  using (created_by = auth.uid() or public.can_approve(company_id));

drop policy actions_all on public.meeting_actions;
create policy actions_all on public.meeting_actions for all to authenticated
  using (public.is_staff(company_id)
    or exists (select 1 from public.meetings m
      where m.id = meeting_id and m.scope = 'general' and public.i_am_staff()))
  with check (public.is_staff(company_id)
    or exists (select 1 from public.meetings m
      where m.id = meeting_id and m.scope = 'general' and public.i_am_staff()));

-- Guest attendance record: staff of the company, or any staff for general.
drop policy mg_read on public.meeting_guests;
create policy mg_read on public.meeting_guests for select to authenticated
  using (exists (select 1 from public.meetings m where m.id = meeting_id
    and (public.is_staff(m.company_id) or (m.scope = 'general' and public.i_am_staff()))));

-- The one place that decides who may enter a room. General group meetings
-- admit every ADITH staff member; the wider link switches still apply.
create or replace function public.meeting_for_join(p_code text) returns public.meetings
language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to join a meeting.'; end if;
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if now() < m.starts_at - interval '30 minutes' then raise exception 'This meeting has not opened yet. It opens 30 minutes before the start.'; end if;
  if now() > m.starts_at + make_interval(mins => m.duration_min) + interval '12 hours' then raise exception 'This meeting is over.'; end if;
  if not (public.is_staff(m.company_id)
      or (m.scope = 'general' and public.is_staff_anywhere(auth.uid()))
      or m.join_access in ('signed_in', 'link')) then
    raise exception 'You do not have access to this meeting. Ask the host to open it to people with the link.';
  end if;
  return m;
end $$;

-- Room info carries the scope and a clear host label, so the lobby, the room
-- and the floating bar can say "General group meeting" instead of a company.
create or replace function public.meeting_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype; host boolean;
begin
  m := public.meeting_for_join(p_code);
  host := m.created_by = auth.uid() or public.can_approve(m.company_id);
  if m.locked and not host then raise exception 'This meeting is locked by the host.'; end if;
  return jsonb_build_object('id', m.id, 'title', m.title,
    'company', coalesce((select name from public.companies where id = m.company_id), 'ADITH general group'),
    'scope', m.scope, 'is_host', host, 'access', m.join_access, 'starts_at', m.starts_at,
    'locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

create or replace function public.join_meeting(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; host boolean;
begin
  m := public.meeting_for_join(p_code);
  host := m.created_by = auth.uid() or public.can_approve(m.company_id);
  if m.locked and not host then raise exception 'This meeting is locked by the host.'; end if;
  perform public.log_event('meeting.joined', 'meeting', m.id::text, m.company_id, '{}');
  return jsonb_build_object('id', m.id, 'title', m.title,
    'company', coalesce((select name from public.companies where id = m.company_id), 'ADITH general group'),
    'scope', m.scope, 'signal_key', m.signal_key, 'starts_at', m.starts_at, 'room_code', m.room_code,
    'is_host', host, 'access', m.join_access, 'locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

create or replace function public.meeting_public_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found then return null; end if;
  return jsonb_build_object('title', m.title,
    'company', coalesce((select name from public.companies where id = m.company_id), 'ADITH general group'),
    'scope', m.scope, 'guests_allowed', m.join_access = 'link', 'open', public.meeting_is_open(m),
    'ended', m.ended_at is not null, 'starts_at', m.starts_at,
    'locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

create or replace function public.meeting_guest_join(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; nm text := btrim(coalesce(p_name, ''));
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if m.join_access <> 'link' then raise exception 'This meeting is not open to guests. Sign in to join.'; end if;
  if m.locked then raise exception 'This meeting is locked by the host.'; end if;
  if not public.meeting_is_open(m) then raise exception 'This meeting is not open yet.'; end if;
  if char_length(nm) not between 2 and 60 then raise exception 'Enter your name (2 to 60 characters).'; end if;
  if (select count(*) from public.meeting_guests g where g.meeting_id = m.id and g.joined_at > now() - interval '10 minutes') >= 300 then
    raise exception 'Too many guests are joining this meeting. Ask the host.';
  end if;
  insert into public.meeting_guests (meeting_id, display_name) values (m.id, nm);
  return jsonb_build_object('id', m.id, 'title', m.title,
    'company', coalesce((select name from public.companies where id = m.company_id), 'ADITH general group'),
    'scope', m.scope);
end $$;

-- Notifications: a general group meeting tells every ADITH staff member and
-- says so plainly; company meetings keep telling that company's staff.
create or replace function public.notify_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if new.scope = 'general' then
    for r in select distinct m.user_id from public.memberships m
        where m.role in ('group_owner', 'group_admin', 'company_admin', 'manager', 'member') loop
      perform public.notify_user(r, null, 'meetings', 'General group meeting scheduled', new.title,
        case when exists (select 1 from public.memberships mm where mm.user_id = r and mm.company_id is null)
          then '/hq/meetings'
          else '/c/' || public.company_slug((select mm.company_id from public.memberships mm
            where mm.user_id = r and mm.company_id is not null
              and mm.role in ('company_admin', 'manager', 'member')
            order by mm.created_at limit 1)) || '/meetings' end,
        new.created_by);
    end loop;
    return new;
  end if;
  for r in select public.company_staff(new.company_id) loop
    perform public.notify_user(r, new.company_id, 'meetings', 'Meeting scheduled', new.title,
      case when exists (select 1 from public.memberships m where m.user_id = r and m.company_id is null)
        then '/hq/meetings' else '/c/' || public.company_slug(new.company_id) || '/meetings' end, new.created_by);
  end loop;
  return new;
end $$;
