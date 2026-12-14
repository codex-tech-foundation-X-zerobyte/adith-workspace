-- Human resources: HR officers, leave requests, onboarding checklists and a stage for each job application.
-- Rules live in the database, not in the screens:
--   * only HR officers (per company or the whole group) and HQ see HR records; a person always sees their own leave
--   * nobody decides their own leave; a refusal needs a short reason
--   * leave notes are optional and are never copied into the audit log
-- Headcount, new hires and open roles are not stored here: they are read from memberships and job_openings.

create table public.hr_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete cascade, -- null = the whole group
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, company_id)
);

create function public.hr_is_officer(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.hr_members h where h.user_id = auth.uid() and (h.company_id is null or h.company_id = cid));
$$;

-- ---------- recruitment stage on applications ----------
alter table public.job_applications
  add column stage text not null default 'submitted' check (stage in ('submitted','under_review','shortlisted','interview_scheduled','accepted','rejected','withdrawn')),
  add column stage_changed_at timestamptz,
  add column stage_changed_by uuid references auth.users(id) on delete set null;

create policy apps_read_hr on public.job_applications for select to authenticated
  using (exists (select 1 from public.job_openings j where j.id = job_id and public.hr_is_officer(j.company_id)));

create function public.hr_set_stage(p_id uuid, p_stage text) returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if p_stage not in ('submitted','under_review','shortlisted','interview_scheduled','accepted','rejected','withdrawn') then raise exception 'Unknown stage.'; end if;
  select j.company_id into cid from public.job_applications a join public.job_openings j on j.id = a.job_id where a.id = p_id;
  if cid is null then raise exception 'Application not found.'; end if;
  if not (public.is_company_admin(cid) or public.hr_is_officer(cid)) then raise exception 'Only HR officers can move an application.'; end if;
  update public.job_applications set stage = p_stage, stage_changed_at = now(), stage_changed_by = auth.uid() where id = p_id;
  perform public.log_event('hr.application.stage', 'job_application', p_id::text, cid, jsonb_build_object('stage', p_stage));
end $$;

-- ---------- leave ----------
create table public.hr_leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  leave_type text not null check (leave_type in ('annual','sick','parental','compassionate','unpaid','other')),
  starts_on date not null,
  ends_on date not null,
  note text check (char_length(note) <= 300), -- optional; asked not to include medical details
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
create index hr_leave_company on public.hr_leave_requests (company_id, status, starts_on);

create function public.hr_request_leave(p_company uuid, p_type text, p_start date, p_end date, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = p_company and m.role not in ('client','vendor')) then
    raise exception 'You can only request leave in a company where you work.'; end if;
  if p_end < p_start then raise exception 'The end date is before the start date.'; end if;
  if p_start < current_date - 30 then raise exception 'That start date is too far in the past.'; end if;
  insert into public.hr_leave_requests (company_id, user_id, leave_type, starts_on, ends_on, note)
  values (p_company, auth.uid(), p_type, p_start, p_end, nullif(trim(p_note), '')) returning id into rid;
  perform public.log_event('hr.leave.requested', 'hr_leave', rid::text, p_company, '{}');
  return rid;
end $$;

create function public.hr_cancel_leave(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.hr_leave_requests%rowtype;
begin
  select * into r from public.hr_leave_requests where id = p_id for update;
  if not found or r.user_id <> auth.uid() then raise exception 'You can only cancel your own leave.'; end if;
  if r.status not in ('pending','approved') or r.ends_on < current_date then raise exception 'This leave can no longer be cancelled.'; end if;
  update public.hr_leave_requests set status = 'cancelled' where id = p_id;
  perform public.log_event('hr.leave.cancelled', 'hr_leave', p_id::text, r.company_id, '{}');
end $$;

create function public.hr_decide_leave(p_id uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.hr_leave_requests%rowtype;
begin
  select * into r from public.hr_leave_requests where id = p_id for update;
  if not found then raise exception 'Leave request not found.'; end if;
  if not public.hr_is_officer(r.company_id) then raise exception 'Only HR officers can decide leave.'; end if;
  if r.user_id = auth.uid() then raise exception 'You cannot decide your own leave.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided or cancelled.'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Choose approve or reject.'; end if;
  if p_decision = 'rejected' and char_length(coalesce(trim(p_note), '')) < 5 then raise exception 'Give a short reason when you refuse leave.'; end if;
  update public.hr_leave_requests set status = p_decision, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(p_note), '') where id = p_id;
  perform public.log_event('hr.leave.' || p_decision, 'hr_leave', p_id::text, r.company_id, '{}');
end $$;

-- ---------- onboarding ----------
create table public.hr_onboarding (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  person_name text not null check (char_length(person_name) between 2 and 120),
  role_title text check (char_length(role_title) <= 120),
  starts_on date,
  user_id uuid references auth.users(id) on delete set null, -- set when the person already has an account
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.hr_onboarding_tasks (
  id uuid primary key default gen_random_uuid(),
  onboarding_id uuid not null references public.hr_onboarding(id) on delete cascade,
  position int not null,
  title text not null check (char_length(title) between 2 and 140),
  done boolean not null default false,
  done_by uuid references auth.users(id) on delete set null,
  done_at timestamptz
);
create index on public.hr_onboarding_tasks (onboarding_id, position);

create function public.hr_start_onboarding(p_company uuid, p_name text, p_role text, p_start date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare oid uuid; t text; i int := 0;
begin
  if not public.hr_is_officer(p_company) then raise exception 'Only HR officers can start onboarding.'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Enter the new person''s name.'; end if;
  insert into public.hr_onboarding (company_id, person_name, role_title, starts_on, created_by)
  values (p_company, trim(p_name), nullif(trim(p_role), ''), p_start, auth.uid()) returning id into oid;
  foreach t in array array['Contract signed','Accounts and access created','Equipment issued','Orientation held','30-day check-in'] loop
    i := i + 1;
    insert into public.hr_onboarding_tasks (onboarding_id, position, title) values (oid, i, t);
  end loop;
  perform public.log_event('hr.onboarding.started', 'hr_onboarding', oid::text, p_company, '{}');
  return oid;
end $$;

create function public.hr_set_task(p_id uuid, p_done boolean) returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select o.company_id into cid from public.hr_onboarding_tasks t join public.hr_onboarding o on o.id = t.onboarding_id where t.id = p_id;
  if cid is null then raise exception 'Task not found.'; end if;
  if not public.hr_is_officer(cid) then raise exception 'Only HR officers can change onboarding.'; end if;
  update public.hr_onboarding_tasks set done = p_done, done_by = case when p_done then auth.uid() end, done_at = case when p_done then now() end where id = p_id;
end $$;


-- headcount, new hires (last 30 days) and people on approved leave today, only for companies the caller is an HR officer of
create function public.hr_headcount() returns table (company_id uuid, headcount int, new_hires int, on_leave int)
language sql stable security definer set search_path = '' as $$
  select c.id,
    (select count(distinct m.user_id) from public.memberships m where m.company_id = c.id and m.role not in ('client','vendor'))::int,
    (select count(distinct m.user_id) from public.memberships m where m.company_id = c.id and m.role not in ('client','vendor') and m.created_at >= now() - interval '30 days')::int,
    (select count(distinct l.user_id) from public.hr_leave_requests l where l.company_id = c.id and l.status = 'approved' and current_date between l.starts_on and l.ends_on)::int
  from public.companies c where public.hr_is_officer(c.id);
$$;

-- ---------- row level security ----------
alter table public.hr_members enable row level security;
alter table public.hr_leave_requests enable row level security;
alter table public.hr_onboarding enable row level security;
alter table public.hr_onboarding_tasks enable row level security;

create policy hrm_read on public.hr_members for select to authenticated using (public.is_hq() or user_id = auth.uid());
create policy hrm_manage on public.hr_members for all to authenticated using (public.is_hq()) with check (public.is_hq());
create policy hrl_read on public.hr_leave_requests for select to authenticated using (user_id = auth.uid() or public.hr_is_officer(company_id));
create policy hro_read on public.hr_onboarding for select to authenticated using (public.hr_is_officer(company_id));
create policy hrt_read on public.hr_onboarding_tasks for select to authenticated
  using (exists (select 1 from public.hr_onboarding o where o.id = onboarding_id and public.hr_is_officer(o.company_id)));

revoke all on public.hr_members, public.hr_leave_requests, public.hr_onboarding, public.hr_onboarding_tasks from anon;
revoke insert, update, delete on public.hr_leave_requests, public.hr_onboarding, public.hr_onboarding_tasks from authenticated;

-- functions: signed-in people only
revoke all on function public.hr_set_stage, public.hr_request_leave, public.hr_cancel_leave, public.hr_decide_leave, public.hr_start_onboarding, public.hr_set_task from public, anon;
grant execute on function public.hr_set_stage, public.hr_request_leave, public.hr_cancel_leave, public.hr_decide_leave, public.hr_start_onboarding, public.hr_set_task to authenticated;
grant execute on function public.hr_is_officer to authenticated;
revoke all on function public.hr_headcount from public, anon;
grant execute on function public.hr_headcount to authenticated;
