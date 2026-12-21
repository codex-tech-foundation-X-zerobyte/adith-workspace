-- ADITH department specialist tools + department check-in (21 Dec, Samuel).
-- Samuel checked the 0052 rebuild: departments had module links but not the
-- actual Codex specialist tools (developer, backend, marketing, cybersecurity
-- tools), and check-in was company-wide instead of by department.
-- Additive only: no existing row is deleted or moved.
--
-- 1. department_records: one generic table behind every records tool
--    (bugs, incidents, security issues, campaigns, leads, content, ...),
--    department-scoped in RLS exactly like Codex.
-- 2. Specialist tool keys seeded into each system department's tool set;
--    dept_set_tools accepts module keys + specialist keys.
-- 3. Department check-in: presence + daily reports gain department and
--    planned stay (from/to). Check-in/out go through RPCs; the three
--    founders (group owner, and group admins who are company admins of
--    their own company: Samuel, Paul, Ekpo) are exempt and see all
--    departments' presence.

-- 1. Department records -------------------------------------------------------
create table if not exists public.department_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 60),
  title text not null check (char_length(title) between 1 and 300),
  stage text not null default 'New' check (char_length(stage) between 1 and 80),
  fields jsonb not null default '{}'::jsonb,
  assignee_id uuid references auth.users(id) on delete set null,
  due_date date,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists department_records_dept_kind
  on public.department_records (department_id, kind, created_at desc);
create index if not exists department_records_company
  on public.department_records (company_id, created_at desc);
alter table public.department_records enable row level security;

-- Company must match the department's company; assignee must belong to the
-- department; identity columns never change after creation.
create or replace function public.department_records_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare dept_company uuid;
begin
  select company_id into dept_company from public.departments where id = new.department_id;
  if dept_company is null then raise exception 'Department not found.'; end if;
  new.company_id := dept_company;
  if tg_op = 'UPDATE' then
    if new.department_id <> old.department_id or new.kind <> old.kind
       or new.created_by <> old.created_by then
      raise exception 'A record cannot change department, kind or author.' using errcode = '42501';
    end if;
  end if;
  if new.assignee_id is not null and not exists (
    select 1 from public.membership_departments md
    join public.memberships m on m.id = md.membership_id
    where md.department_id = new.department_id and m.user_id = new.assignee_id)
    and not public.is_hq() then
    raise exception 'Assignee must belong to this department.';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists department_records_guard on public.department_records;
create trigger department_records_guard before insert or update
  on public.department_records for each row
  execute function public.department_records_guard();

drop policy if exists department_records_read on public.department_records;
create policy department_records_read on public.department_records
  for select to authenticated
  using (public.is_company_admin(company_id) or public.is_department_member(department_id));
drop policy if exists department_records_insert on public.department_records;
create policy department_records_insert on public.department_records
  for insert to authenticated
  with check (created_by = auth.uid()
    and (public.is_company_admin(company_id) or public.is_department_member(department_id)));
drop policy if exists department_records_update on public.department_records;
create policy department_records_update on public.department_records
  for update to authenticated
  using (public.is_company_admin(company_id) or public.is_department_admin(department_id)
         or created_by = auth.uid() or assignee_id = auth.uid())
  with check (public.is_company_admin(company_id) or public.is_department_admin(department_id)
         or created_by = auth.uid() or assignee_id = auth.uid());
drop policy if exists department_records_delete on public.department_records;
create policy department_records_delete on public.department_records
  for delete to authenticated
  using (public.is_company_admin(company_id) or public.is_department_admin(department_id));

-- 2. Specialist tool sets -----------------------------------------------------
-- Append each system department's specialist tools to its existing set
-- (module tools from 0052 stay; nothing is removed).
update public.departments d set tools = (
  select coalesce(jsonb_agg(distinct t), '[]'::jsonb)
  from jsonb_array_elements_text(d.tools || v.extra::jsonb) as t)
from (values
  ('frontend-development', '["bug-tracker","repositories","api-tester","json-tools","http-inspector","color-contrast"]'),
  ('backend-development', '["bug-tracker","repositories","api-tester","json-tools","jwt-tools","cron-explainer","uuid-generator","webhook-log"]'),
  ('devops', '["incident-log","domain-watch","backup-log","repositories","cron-explainer","status-reference","http-inspector"]'),
  ('cybersecurity', '["security-issues","config-audits","training-log","hash-tools","jwt-tools","encode-tools","url-tools","secret-generator","header-analysis","dns-inspection","log-analysis"]'),
  ('ui-ux-design', '["design-reviews","component-library","color-contrast"]'),
  ('graphics-creative', '["creative-requests","brand-assets","color-contrast"]'),
  ('content', '["content-scripts","content-captions","content-articles","content-calendar","text-diff","brand-assets"]'),
  ('marketing', '["campaign-planner","lead-tracker","analytics-log","marketing-reports","utm-builder","url-tools"]'),
  ('finance', '["reconciliation-log","vendor-watch"]'),
  ('customer-service', '["escalations","customer-feedback"]')
) as v(slug, extra)
where d.slug = v.slug;

-- dept_set_tools: same contract as 0052, wider known-key list.
create or replace function public.dept_set_tools(p_department uuid, p_tools jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare clean jsonb;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not public.can_manage_department(p_department) then
    raise exception 'Only HQ, a company admin, or this department''s admin can change its tools.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(distinct t), '[]'::jsonb) into clean
  from jsonb_array_elements_text(coalesce(p_tools, '[]'::jsonb)) as t
  where t in ('overview','department','chat','office','calendar','tasks','projects',
              'decisions','departments','people','documents','meetings','approvals',
              'clients','presentations','finance','hr','requests','ai',
              'bug-tracker','repositories','api-tester','json-tools','http-inspector',
              'jwt-tools','cron-explainer','uuid-generator','webhook-log','incident-log',
              'domain-watch','backup-log','status-reference','security-issues',
              'config-audits','training-log','hash-tools','encode-tools','url-tools',
              'secret-generator','header-analysis','dns-inspection','log-analysis',
              'design-reviews','component-library','creative-requests','brand-assets',
              'color-contrast','content-scripts','content-captions','content-articles',
              'content-calendar','text-diff','campaign-planner','lead-tracker',
              'analytics-log','marketing-reports','utm-builder','reconciliation-log',
              'vendor-watch','escalations','customer-feedback');
  if not (clean @> '["overview"]'::jsonb) then clean := clean || '["overview"]'::jsonb; end if;
  if not (clean @> '["department"]'::jsonb) then clean := clean || '["department"]'::jsonb; end if;
  update public.departments set tools = clean where id = p_department;
end $$;
revoke all on function public.dept_set_tools(uuid, jsonb) from public, anon;
grant execute on function public.dept_set_tools(uuid, jsonb) to authenticated;

-- 3. Department check-in ------------------------------------------------------
alter table public.office_presence
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists planned_from timestamptz,
  add column if not exists planned_until timestamptz,
  add column if not exists checked_out_at timestamptz;
alter table public.daily_reports
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists planned_from timestamptz,
  add column if not exists planned_until timestamptz;

-- The three founders are exempt from department check-in: the group owner,
-- and a group admin who is also a company admin (Paul of Rizzbase, Ekpo of
-- Sterling). A future HQ admin without a company is not exempt by this rule.
create or replace function public.is_founder(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.user_id = uid and m.company_id is null and m.role = 'group_owner')
      or (exists (select 1 from public.memberships m
                  where m.user_id = uid and m.company_id is null and m.role = 'group_admin')
          and exists (select 1 from public.memberships m
                      where m.user_id = uid and m.company_id is not null
                        and m.role = 'company_admin'));
$$;
revoke all on function public.is_founder(uuid) from public, anon;
grant execute on function public.is_founder(uuid) to authenticated;

-- Check in to your department office, stating how long you will stay.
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
  insert into public.office_presence
    (user_id, company_id, department_id, status, focus, checked_in_at,
     planned_from, planned_until, checked_out_at, last_seen_at, updated_at)
  values (auth.uid(), cid, p_department, p_status::public.presence_status,
          nullif(trim(coalesce(p_focus, '')), ''), now(), p_from, p_until, null, now(), now())
  on conflict (user_id) do update set
    company_id = excluded.company_id, department_id = excluded.department_id,
    status = excluded.status, focus = excluded.focus,
    checked_in_at = excluded.checked_in_at, planned_from = excluded.planned_from,
    planned_until = excluded.planned_until, checked_out_at = null,
    last_seen_at = now(), updated_at = now();
  insert into public.daily_reports
    (user_id, company_id, department_id, report_date, focus, checked_in_at,
     planned_from, planned_until, updated_at)
  values (auth.uid(), cid, p_department, today,
          nullif(trim(coalesce(p_focus, '')), ''), now(), p_from, p_until, now())
  on conflict (user_id, company_id, report_date) do update set
    department_id = excluded.department_id,
    focus = coalesce(excluded.focus, public.daily_reports.focus),
    checked_in_at = excluded.checked_in_at,
    planned_from = excluded.planned_from, planned_until = excluded.planned_until,
    checked_out_at = null, updated_at = now();
  perform public.log_event('office.check_in', 'department', p_department::text, cid,
    jsonb_build_object('planned_from', p_from, 'planned_until', p_until));
end $$;

create or replace function public.dept_check_out()
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid; dept uuid; today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id, department_id into cid, dept
    from public.office_presence where user_id = auth.uid();
  update public.office_presence set status = 'offline', checked_out_at = now(),
    last_seen_at = now(), updated_at = now()
   where user_id = auth.uid();
  update public.daily_reports set checked_out_at = now(), updated_at = now()
   where user_id = auth.uid() and report_date = today
     and (cid is null or company_id = cid);
  perform public.log_event('office.check_out', 'department', coalesce(dept::text, ''), cid, '{}'::jsonb);
end $$;

-- Presence by department. Company staff see their company's departments;
-- HQ/founders see every department. A department admin manages (sees the
-- full list for) their own department through the same view.
create or replace function public.department_presence(cid uuid default null)
returns table(user_id uuid, name text, company_id uuid, department_id uuid,
              department_name text, status text, focus text,
              checked_in_at timestamptz, planned_from timestamptz,
              planned_until timestamptz, is_founder boolean)
language sql stable security definer set search_path = '' as $$
  select p.user_id,
         coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1), 'Colleague'),
         p.company_id, p.department_id, d.name, p.status::text, p.focus,
         p.checked_in_at, p.planned_from, p.planned_until,
         public.is_founder(p.user_id)
  from public.office_presence p
  join public.profiles pr on pr.id = p.user_id
  left join public.departments d on d.id = p.department_id
  where (cid is null or p.company_id = cid)
    and (public.is_hq() or (cid is not null and public.is_staff(cid))
         or (p.company_id is not null and public.is_staff(p.company_id)));
$$;

revoke all on function public.dept_check_in(uuid, timestamptz, timestamptz, text, text),
  public.dept_check_out(), public.department_presence(uuid) from public, anon;
grant execute on function public.dept_check_in(uuid, timestamptz, timestamptz, text, text),
  public.dept_check_out(), public.department_presence(uuid) to authenticated;

-- Daily reports: a department admin can read their department's reports.
drop policy if exists daily_reports_read on public.daily_reports;
create policy daily_reports_read on public.daily_reports for select to authenticated
  using (user_id = auth.uid() or public.is_hq()
         or (company_id is not null and public.can_approve(company_id))
         or (department_id is not null and public.is_department_admin(department_id)));
