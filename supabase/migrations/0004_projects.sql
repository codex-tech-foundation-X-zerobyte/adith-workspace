-- Projects and tasks, private to each company's staff (clients and vendors are excluded for now)
create type public.project_status as enum ('planning','active','on_hold','done');
create type public.task_status as enum ('todo','doing','done');

create function public.is_staff(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.memberships m
    where m.user_id = auth.uid() and m.company_id = cid and m.role in ('company_admin','manager','member'));
$$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 140),
  description text check (char_length(description) <= 2000),
  status public.project_status not null default 'planning',
  owner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.projects (company_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  status public.task_status not null default 'todo',
  assignee_id uuid references auth.users(id) on delete set null,
  due_date date,
  created_at timestamptz not null default now()
);
create index on public.tasks (project_id);

-- a task always belongs to the same company as its project; callers cannot choose otherwise
create function public.tasks_set_company() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select company_id into new.company_id from public.projects where id = new.project_id;
  if new.company_id is null then raise exception 'unknown project'; end if;
  return new;
end $$;
create trigger tasks_company before insert or update of project_id on public.tasks for each row execute function public.tasks_set_company();

create function public.audit_project() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.log_event('project.deleted','project',old.id::text,old.company_id,jsonb_build_object('name',old.name));
    return old;
  end if;
  perform public.log_event('project.created','project',new.id::text,new.company_id,jsonb_build_object('name',new.name));
  return new;
end $$;
create trigger projects_audit after insert or delete on public.projects for each row execute function public.audit_project();

alter table public.projects enable row level security;
alter table public.tasks enable row level security;
create policy projects_staff on public.projects for all to authenticated
  using (public.is_staff(company_id)) with check (public.is_staff(company_id));
create policy tasks_staff on public.tasks for all to authenticated
  using (public.is_staff(company_id)) with check (public.is_staff(company_id));
