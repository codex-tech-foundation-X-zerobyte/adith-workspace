-- ADITH departments rebuild (Codex model, adapted to ADITH companies/HQ).
-- Departments stop being decoration: a placement carries a department-admin
-- flag, each department carries the tool set its members get, and that
-- placement decides the company sidebar, direct-URL access to gated tools
-- (app layout guard) and department task visibility (RLS below).
-- Additive only: no existing row is deleted or moved. The legacy
-- memberships.department_id column is kept synced to the primary department
-- (Finance headship still reads it as a fallback).

-- 1. Schema -------------------------------------------------------------------
alter table public.membership_departments
  add column if not exists is_admin boolean not null default false;
alter table public.departments
  add column if not exists tools jsonb not null default '[]'::jsonb,
  add column if not exists tagline text check (char_length(tagline) <= 200);

-- Exactly one primary department per membership (Codex rule).
create unique index if not exists membership_departments_one_primary
  on public.membership_departments (membership_id) where is_primary;

-- Backfill junction from the legacy column (idempotent), then seed tool sets.
insert into public.membership_departments (membership_id, department_id, is_primary)
select id, department_id, true from public.memberships where department_id is not null
on conflict do nothing;

-- Tool keys map to real company routes (see src/lib/departmentTools.ts):
-- overview chat office calendar tasks projects decisions departments people
-- documents meetings approvals clients presentations finance hr requests ai
-- department (the member's own department home). Finance and HR are only in
-- the departments that own them; client-facing tools only where relevant.
update public.departments d set
  tools = v.tools::jsonb,
  tagline = coalesce(d.tagline, v.tagline)
from (values
  ('frontend-development','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","ai"]','Interfaces people love to use.'),
  ('backend-development','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","ai"]','APIs, data and the engine room.'),
  ('devops','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","ai"]','Hosting, deploys and keeping it up.'),
  ('cybersecurity','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","ai"]','Access, audits and incident response.'),
  ('ui-ux-design','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations"]','Research, flows and design systems.'),
  ('graphics-creative','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations"]','Brand, graphics and creative production.'),
  ('content','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations"]','Writing, scripts and editorial.'),
  ('marketing','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","clients","requests"]','Campaigns, social and growth.'),
  ('finance','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","finance","hr"]','Budgets, payments and reconciliation.'),
  ('customer-service','["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations","clients","requests","hr"]','Support, onboarding and customer success.')
) as v(slug, tools, tagline)
where d.slug = v.slug and (d.tools = '[]'::jsonb or d.tools is null);

-- Admin-added (non-system) departments get the common tool set, never finance/HR.
update public.departments
set tools = '["overview","department","chat","office","calendar","tasks","projects","decisions","departments","documents","meetings","approvals","presentations"]'::jsonb
where tools = '[]'::jsonb or tools is null;

-- 2. Helpers (security definer, strict search_path) ---------------------------
create or replace function public.my_department_ids(cid uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(md.department_id), '{}')
  from public.membership_departments md
  join public.memberships m on m.id = md.membership_id
  where m.user_id = auth.uid() and m.company_id = cid;
$$;

create or replace function public.is_department_member(dept uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membership_departments md
    join public.memberships m on m.id = md.membership_id
    where md.department_id = dept and m.user_id = auth.uid());
$$;

create or replace function public.is_department_admin(dept uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membership_departments md
    join public.memberships m on m.id = md.membership_id
    where md.department_id = dept and md.is_admin and m.user_id = auth.uid());
$$;

-- Union of tools across every department the person belongs to in a company.
create or replace function public.department_tools_for(uid uuid, cid uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct t), '{}')
  from public.membership_departments md
  join public.memberships m on m.id = md.membership_id
  join public.departments d on d.id = md.department_id
  cross join lateral jsonb_array_elements_text(d.tools) as t
  where m.user_id = uid and m.company_id = cid;
$$;

create or replace function public.can_manage_department(dept uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.departments d
                 where d.id = dept and public.is_company_admin(d.company_id))
      or public.is_department_admin(dept);
$$;

revoke all on function public.my_department_ids(uuid), public.is_department_member(uuid),
  public.is_department_admin(uuid), public.department_tools_for(uuid, uuid),
  public.can_manage_department(uuid) from public, anon;
grant execute on function public.my_department_ids(uuid), public.is_department_member(uuid),
  public.is_department_admin(uuid), public.department_tools_for(uuid, uuid),
  public.can_manage_department(uuid) to authenticated;

-- 3. Legacy column sync: memberships.department_id mirrors the primary ------
create or replace function public.sync_legacy_department() returns trigger
language plpgsql security definer set search_path = '' as $$
declare mid uuid := coalesce(new.membership_id, old.membership_id);
begin
  update public.memberships m set department_id = (
    select md.department_id from public.membership_departments md
    where md.membership_id = mid
    order by md.is_primary desc, md.created_at asc limit 1)
  where m.id = mid;
  return coalesce(new, old);
end $$;
drop trigger if exists membership_departments_sync_legacy on public.membership_departments;
create trigger membership_departments_sync_legacy
  after insert or update or delete on public.membership_departments
  for each row execute function public.sync_legacy_department();

-- 4. Placement RPCs -----------------------------------------------------------
-- One door for place/move/make-admin so rights are checked in the database,
-- not just hidden in the UI. HQ/company_admin manage every department of the
-- company; a department admin manages only their own department. Nobody
-- grants themselves department admin (company_admin/HQ already have full
-- access; a plain member can never self-promote). Moving the primary
-- department sets the admin flag on the new primary only when explicitly
-- passed true (demote-on-move, Codex rule).
create or replace function public.dept_place(p_membership uuid, p_department uuid,
  p_is_admin boolean default false, p_primary boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid; target uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id into cid from public.departments where id = p_department;
  if cid is null then raise exception 'Department not found.'; end if;
  select user_id into target from public.memberships
   where id = p_membership and company_id = cid and role in ('company_admin','manager','member');
  if target is null then raise exception 'That person is not staff of this company.'; end if;
  if not public.can_manage_department(p_department) then
    raise exception 'Only HQ, a company admin, or this department''s admin can place people here.' using errcode = '42501';
  end if;
  perform set_config('adith.dept_rpc', '1', true);
  if p_is_admin and target = auth.uid() and not public.is_company_admin(cid) then
    raise exception 'You cannot make yourself department admin.' using errcode = '42501';
  end if;
  if p_primary then
    update public.membership_departments set is_primary = false
     where membership_id = p_membership and is_primary and department_id <> p_department;
  end if;
  insert into public.membership_departments (membership_id, department_id, is_admin, is_primary)
  values (p_membership, p_department, coalesce(p_is_admin, false),
          p_primary or not exists (select 1 from public.membership_departments where membership_id = p_membership))
  on conflict (membership_id, department_id) do update
    set is_admin = excluded.is_admin,
        is_primary = membership_departments.is_primary or excluded.is_primary;
  -- If the person ended up with no primary, promote the oldest placement.
  if not exists (select 1 from public.membership_departments where membership_id = p_membership and is_primary) then
    update public.membership_departments set is_primary = true
     where membership_id = p_membership
       and department_id = (select department_id from public.membership_departments
                            where membership_id = p_membership order by created_at asc limit 1);
  end if;
end $$;

create or replace function public.dept_remove(p_membership uuid, p_department uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid; was_primary boolean;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select company_id into cid from public.departments where id = p_department;
  if cid is null then raise exception 'Department not found.'; end if;
  if not public.can_manage_department(p_department) then
    raise exception 'Only HQ, a company admin, or this department''s admin can remove people here.' using errcode = '42501';
  end if;
  perform set_config('adith.dept_rpc', '1', true);
  select is_primary into was_primary from public.membership_departments
   where membership_id = p_membership and department_id = p_department;
  delete from public.membership_departments
   where membership_id = p_membership and department_id = p_department;
  if was_primary then
    update public.membership_departments set is_primary = true
     where membership_id = p_membership
       and department_id = (select department_id from public.membership_departments
                            where membership_id = p_membership order by created_at asc limit 1);
  end if;
end $$;

-- Department admin (or company_admin/HQ) edits their department's tool set.
-- Only known tool keys are accepted; overview/department always stay.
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
              'clients','presentations','finance','hr','requests','ai');
  if not (clean @> '["overview"]'::jsonb) then clean := clean || '["overview"]'::jsonb; end if;
  if not (clean @> '["department"]'::jsonb) then clean := clean || '["department"]'::jsonb; end if;
  update public.departments set tools = clean where id = p_department;
end $$;

revoke all on function public.dept_place(uuid, uuid, boolean, boolean),
  public.dept_remove(uuid, uuid), public.dept_set_tools(uuid, jsonb) from public, anon;
grant execute on function public.dept_place(uuid, uuid, boolean, boolean),
  public.dept_remove(uuid, uuid), public.dept_set_tools(uuid, jsonb) to authenticated;

-- Direct table writes stay company_admin/HQ only (existing policy); the RPCs
-- above are the department-admin path. Guard trigger also stops any
-- authenticated non-manager write that somehow reaches the table.
create or replace function public.membership_departments_admin_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then return coalesce(new, old); end if; -- service role (invite)
  if coalesce(current_setting('adith.dept_rpc', true), '') = '1' then return coalesce(new, old); end if; -- checked RPC path
  select company_id into cid from public.departments
   where id = coalesce(new.department_id, old.department_id);
  if cid is not null and not public.is_company_admin(cid)
     and not public.is_department_admin(coalesce(new.department_id, old.department_id)) then
    raise exception 'Only HQ, a company admin, or this department''s admin can change placements.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists membership_departments_admin_guard on public.membership_departments;
create trigger membership_departments_admin_guard
  before insert or update or delete on public.membership_departments
  for each row execute function public.membership_departments_admin_guard();

-- 5. Department task visibility ----------------------------------------------
-- A task tagged with a department is visible to that department's members,
-- its assignee, and company_admin/HQ. Untagged tasks stay company-visible,
-- and a member with no department in the company keeps today's access (the
-- gate only bites once a person is placed). is_staff itself is untouched, so
-- office, presence, notifications and MCP keep working as before.
create or replace function public.can_see_department_task(cid uuid, dept uuid, assignee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_company_admin(cid)
      or dept is null
      or assignee = auth.uid()
      or public.is_department_member(dept)
      or not exists (select 1 from public.membership_departments md
                     join public.memberships m on m.id = md.membership_id
                     where m.user_id = auth.uid() and m.company_id = cid);
$$;
revoke all on function public.can_see_department_task(uuid, uuid, uuid) from public, anon;
grant execute on function public.can_see_department_task(uuid, uuid, uuid) to authenticated;

drop policy if exists tasks_staff on public.tasks;
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated
  using (public.is_staff(company_id)
         and public.can_see_department_task(company_id, department_id, assignee_id));
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.is_staff(company_id)
              and public.can_see_department_task(company_id, department_id, assignee_id));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_staff(company_id)
         and public.can_see_department_task(company_id, department_id, assignee_id))
  with check (public.is_staff(company_id)
              and public.can_see_department_task(company_id, department_id, assignee_id));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.is_staff(company_id)
         and public.can_see_department_task(company_id, department_id, assignee_id));

-- Comments follow the task they belong to.
create or replace function public.can_see_task(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tasks t where t.id = tid
                 and public.is_staff(t.company_id)
                 and public.can_see_department_task(t.company_id, t.department_id, t.assignee_id));
$$;
revoke all on function public.can_see_task(uuid) from public, anon;
grant execute on function public.can_see_task(uuid) to authenticated;
drop policy if exists task_comments_read on public.task_comments;
create policy task_comments_read on public.task_comments for select to authenticated
  using (public.can_see_task(task_id));

-- 6. Finance department step honours the real department admin ---------------
-- (legacy manager + memberships.department_id kept as fallback)
drop policy if exists fr_read on public.finance_requests;
create policy fr_read on public.finance_requests for select to authenticated using (
  requester_id = auth.uid() or public.fin_is_finance(company_id) or public.is_company_admin(company_id)
  or (department_id is not null and public.is_department_admin(department_id))
  or (department_id is not null and exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = finance_requests.company_id and m.role = 'manager' and m.department_id = finance_requests.department_id)));

create or replace function public.fin_review(p_id uuid, p_version int, p_step text, p_decision text, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.finance_requests%rowtype; ok boolean := false; cover boolean := false; nxt text;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.version <> p_version then raise exception 'This request changed since you opened it. Reload and review it again.'; end if;
  if r.requester_id = auth.uid() then raise exception 'You cannot review your own request.'; end if;
  if p_decision not in ('approved','rejected','returned') then raise exception 'Choose approve, return or reject.'; end if;
  if p_decision <> 'approved' and char_length(coalesce(trim(p_note), '')) < 5 then raise exception 'Give a short reason when you return or reject a request.'; end if;
  if (p_step = 'finance' and r.status <> 'pending_finance') or (p_step = 'department' and r.status <> 'pending_department') or (p_step = 'final' and r.status <> 'pending_final') or p_step not in ('finance','department','final') then
    raise exception 'This request is not waiting for that review.'; end if;
  if p_step = 'finance' then ok := public.fin_is_finance(r.company_id);
  elsif p_step = 'department' then
    ok := (r.department_id is not null and public.is_department_admin(r.department_id)) or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = r.company_id and (m.role = 'company_admin' or (m.role = 'manager' and r.department_id is not null and m.department_id = r.department_id)));
    if not ok and public.is_hq() then ok := true; cover := true; end if;
  else ok := public.is_hq(); end if;
  if not ok then raise exception 'You are not allowed to review this step.'; end if;
  insert into public.finance_reviews (request_id, version, step, reviewer_id, decision, note, covering) values (p_id, r.version, p_step, auth.uid(), p_decision, nullif(trim(p_note), ''), cover);
  nxt := case when p_decision = 'rejected' then 'rejected' when p_decision = 'returned' then 'returned'
    when p_step = 'finance' then 'pending_department' when p_step = 'department' then 'pending_final' else 'approved' end;
  update public.finance_requests set status = nxt, updated_at = now() where id = p_id;
  perform public.log_event('finance.request.' || p_decision, 'finance_request', p_id::text, r.company_id, jsonb_build_object('step', p_step));
  return nxt;
end $$;

-- Staff-visible roster (membership ids included) so a department admin who is
-- a plain member can still see and manage their team; memberships RLS alone
-- only lets company admins read other people's rows.
create or replace function public.department_roster(cid uuid)
returns table(membership_id uuid, user_id uuid, role text, name text, email text, job_title text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id, m.role::text,
         coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'Colleague'),
         p.email, p.job_title
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.company_id = cid and m.role in ('company_admin','manager','member')
    and (public.is_hq() or public.is_staff(cid));
$$;
revoke all on function public.department_roster(uuid) from public, anon;
grant execute on function public.department_roster(uuid) to authenticated;
create or replace function public.can_read_placement(mid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.id = mid
                 and (m.user_id = auth.uid() or public.is_hq()
                      or (m.company_id is not null and public.is_staff(m.company_id))));
$$;
revoke all on function public.can_read_placement(uuid) from public, anon;
grant execute on function public.can_read_placement(uuid) to authenticated;
drop policy if exists membership_departments_read on public.membership_departments;
create policy membership_departments_read on public.membership_departments for select to authenticated
  using (public.can_read_placement(membership_id));
