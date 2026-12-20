-- ADITH departments + people profiles, adopted from the Codex Tech Foundation platform:
-- the ten standard departments ship with the product for every company, a person can
-- belong to several departments, invites collect a real profile, and each person's
-- page can show workload, completed work, achievements, attendance and projects.

-- 1. Department identity ------------------------------------------------------
alter table public.departments add column if not exists slug text;
alter table public.departments add column if not exists description text check (char_length(description) <= 300);
alter table public.departments add column if not exists is_system boolean not null default false;
create unique index if not exists departments_company_slug_key on public.departments (company_id, slug) where slug is not null;

-- Adopt existing same-name rows, then seed the ten standard departments per company.
update public.departments d set slug = v.slug, description = coalesce(d.description, v.descr), is_system = true
  from (values
    ('Frontend Development','frontend-development','Web interfaces, product screens and client-side engineering.'),
    ('Backend Development','backend-development','APIs, databases, integrations and server-side engineering.'),
    ('DevOps','devops','Hosting, deployments, monitoring and infrastructure.'),
    ('Cybersecurity','cybersecurity','Security audits, access control and incident response.'),
    ('UI/UX Design','ui-ux-design','Product design, research and design systems.'),
    ('Graphics & Creative','graphics-creative','Brand, graphics, motion and creative production.'),
    ('Content','content','Writing, documentation and editorial.'),
    ('Marketing','marketing','Campaigns, social, growth and partnerships.'),
    ('Finance','finance','Budgets, payments, reconciliation and reporting.'),
    ('Customer Service','customer-service','Support, onboarding and customer success.')
  ) as v(name, slug, descr)
 where d.slug is null and lower(d.name) = lower(v.name)
   and not exists (select 1 from public.departments x where x.company_id = d.company_id and x.slug = v.slug);

insert into public.departments (company_id, name, slug, description, is_system)
select c.id, v.name, v.slug, v.descr, true
  from public.companies c
  cross join (values
    ('Frontend Development','frontend-development','Web interfaces, product screens and client-side engineering.'),
    ('Backend Development','backend-development','APIs, databases, integrations and server-side engineering.'),
    ('DevOps','devops','Hosting, deployments, monitoring and infrastructure.'),
    ('Cybersecurity','cybersecurity','Security audits, access control and incident response.'),
    ('UI/UX Design','ui-ux-design','Product design, research and design systems.'),
    ('Graphics & Creative','graphics-creative','Brand, graphics, motion and creative production.'),
    ('Content','content','Writing, documentation and editorial.'),
    ('Marketing','marketing','Campaigns, social, growth and partnerships.'),
    ('Finance','finance','Budgets, payments, reconciliation and reporting.'),
    ('Customer Service','customer-service','Support, onboarding and customer success.')
  ) as v(name, slug, descr)
 where not exists (select 1 from public.departments x where x.company_id = c.id and x.slug = v.slug)
on conflict do nothing;

-- Standard departments cannot be deleted or re-identified.
create or replace function public.protect_system_departments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then raise exception 'The % department is a standard ADITH department and cannot be deleted.', old.name using errcode = 'P0001'; end if;
    return old;
  end if;
  if old.is_system and (new.slug is distinct from old.slug or new.is_system is not true or new.company_id is distinct from old.company_id) then
    raise exception 'The % department is a standard ADITH department; its identity cannot be changed.', old.name using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists protect_system_departments_del on public.departments;
create trigger protect_system_departments_del before delete on public.departments for each row execute function public.protect_system_departments();
drop trigger if exists protect_system_departments_upd on public.departments;
create trigger protect_system_departments_upd before update on public.departments for each row execute function public.protect_system_departments();

-- 2. Multiple departments per person ------------------------------------------
create table if not exists public.membership_departments (
  membership_id uuid not null references public.memberships(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (membership_id, department_id)
);
create index if not exists membership_departments_dept on public.membership_departments (department_id);

insert into public.membership_departments (membership_id, department_id, is_primary)
select id, department_id, true from public.memberships where department_id is not null
on conflict do nothing;

-- A department assignment must stay inside the membership's own company.
create or replace function public.membership_departments_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select company_id into cid from public.memberships where id = new.membership_id;
  if cid is null then raise exception 'HQ memberships do not belong to a company department.' using errcode = '23514'; end if;
  if not exists (select 1 from public.departments d where d.id = new.department_id and d.company_id = cid) then
    raise exception 'Department is not in this company.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists membership_departments_guard on public.membership_departments;
create trigger membership_departments_guard before insert or update on public.membership_departments
  for each row execute function public.membership_departments_guard();

alter table public.membership_departments enable row level security;
drop policy if exists membership_departments_read on public.membership_departments;
create policy membership_departments_read on public.membership_departments for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id
                 and (m.user_id = auth.uid() or public.is_hq() or (m.company_id is not null and public.is_staff(m.company_id)))));
drop policy if exists membership_departments_write on public.membership_departments;
create policy membership_departments_write on public.membership_departments for all to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and m.company_id is not null and public.is_company_admin(m.company_id)))
  with check (exists (select 1 from public.memberships m where m.id = membership_id and m.company_id is not null and public.is_company_admin(m.company_id)));

-- 3. Real profiles -------------------------------------------------------------
alter table public.profiles
  add column if not exists job_title text check (char_length(job_title) <= 120),
  add column if not exists phone text check (char_length(phone) <= 40),
  add column if not exists location text check (char_length(location) <= 120),
  add column if not exists bio text check (char_length(bio) <= 1000),
  add column if not exists skills text check (char_length(skills) <= 500);

-- Nobody may rewrite their own profile email (finance/HR look people up by it);
-- only the service role (auth sync) may change it.
create or replace function public.profiles_guard_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email and auth.uid() is not null then
    raise exception 'Profile email cannot be changed here.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_email on public.profiles;
create trigger profiles_guard_email before update on public.profiles
  for each row execute function public.profiles_guard_email();

-- 4. Achievements ---------------------------------------------------------------
create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  description text check (char_length(description) <= 1000),
  awarded_by uuid references auth.users(id) on delete set null,
  awarded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists achievements_user on public.achievements (user_id, awarded_at desc);
alter table public.achievements enable row level security;
drop policy if exists achievements_read on public.achievements;
create policy achievements_read on public.achievements for select to authenticated
  using (user_id = auth.uid() or public.is_hq() or (company_id is not null and public.is_staff(company_id)));
drop policy if exists achievements_write on public.achievements;
create policy achievements_write on public.achievements for insert to authenticated
  with check (awarded_by = auth.uid() and (public.is_hq() or (company_id is not null and public.is_company_admin(company_id))));
drop policy if exists achievements_delete on public.achievements;
create policy achievements_delete on public.achievements for delete to authenticated
  using (public.is_hq() or (company_id is not null and public.is_company_admin(company_id)));
