-- ADITH office: assignable tasks, presence/check-in, daily reports, decisions, notifications, GitHub repos.
-- Strict RLS: HQ sees all; company staff only their company; clients/vendors excluded via is_staff().
create type public.task_priority as enum ('low','normal','high','urgent');
create type public.presence_status as enum ('online','break','busy','offline');

alter table public.tasks alter column project_id drop not null;
alter table public.tasks
  add column if not exists description text check (char_length(description) <= 4000),
  add column if not exists priority public.task_priority not null default 'normal',
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists completed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();
create index if not exists tasks_company_status_due on public.tasks(company_id,status,due_date);
create index if not exists tasks_assignee_status on public.tasks(assignee_id,status);

create or replace function public.tasks_set_company() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.project_id is not null then
    select company_id into new.company_id from public.projects where id=new.project_id;
    if new.company_id is null then raise exception 'unknown project'; end if;
  end if;
  if new.company_id is null then raise exception 'company required'; end if;
  if new.department_id is not null and not exists(select 1 from public.departments d where d.id=new.department_id and d.company_id=new.company_id) then raise exception 'department not in company'; end if;
  if new.assignee_id is not null and not exists(select 1 from public.memberships m where m.user_id=new.assignee_id and ((m.company_id=new.company_id and m.role in ('company_admin','manager','member')) or (m.company_id is null and m.role in ('group_owner','group_admin')))) then raise exception 'assignee is not staff of this company'; end if;
  new.updated_at=now();
  if new.status='done' and (tg_op='INSERT' or old.status<>'done') then new.completed_at=now(); elsif new.status<>'done' then new.completed_at=null; end if;
  return new;
end $$;
drop trigger if exists tasks_company on public.tasks;
create trigger tasks_company before insert or update on public.tasks for each row execute function public.tasks_set_company();

create table public.task_comments(
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks(id) on delete cascade,
 company_id uuid not null references public.companies(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 4000), created_at timestamptz not null default now());
create index task_comments_task on public.task_comments(task_id,created_at);
create function public.task_comments_set_company() returns trigger language plpgsql security definer set search_path='' as $$
begin select company_id into new.company_id from public.tasks where id=new.task_id; if new.company_id is null then raise exception 'unknown task'; end if; return new; end $$;
create trigger task_comments_company before insert on public.task_comments for each row execute function public.task_comments_set_company();
alter table public.task_comments enable row level security;
create policy task_comments_read on public.task_comments for select to authenticated using(public.is_staff(company_id));
create policy task_comments_add on public.task_comments for insert to authenticated with check(author_id=auth.uid() and exists(select 1 from public.tasks t where t.id=task_id and public.is_staff(t.company_id)));

create table public.office_notifications(
 id uuid primary key default gen_random_uuid(), recipient_id uuid not null references auth.users(id) on delete cascade,
 company_id uuid references public.companies(id) on delete cascade, title text not null check(char_length(title) between 1 and 200),
 body text check(char_length(body)<=1000), href text check(char_length(href)<=500), read_at timestamptz, created_at timestamptz not null default now());
create index office_notifications_recipient on public.office_notifications(recipient_id,read_at,created_at desc);
alter table public.office_notifications enable row level security;
create policy office_notifications_own on public.office_notifications for select to authenticated using(recipient_id=auth.uid());
create policy office_notifications_read_own on public.office_notifications for update to authenticated using(recipient_id=auth.uid()) with check(recipient_id=auth.uid());
revoke insert,delete on public.office_notifications from anon,authenticated;

create function public.notify_task_assignee() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.assignee_id is not null and (tg_op='INSERT' or old.assignee_id is distinct from new.assignee_id) and new.assignee_id<>auth.uid() then
  insert into public.office_notifications(recipient_id,company_id,title,body,href) values(new.assignee_id,new.company_id,'Task assigned to you',new.title,'/hq/tasks');
 end if; return new;
end $$;
create trigger tasks_notify after insert or update of assignee_id on public.tasks for each row execute function public.notify_task_assignee();

create table public.office_presence(
 user_id uuid primary key references auth.users(id) on delete cascade,
 company_id uuid references public.companies(id) on delete set null,
 status public.presence_status not null default 'offline', focus text check(char_length(focus)<=300),
 checked_in_at timestamptz, last_seen_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.office_presence enable row level security;
create policy office_presence_read on public.office_presence for select to authenticated using(public.is_hq() or user_id=auth.uid() or (company_id is not null and public.is_staff(company_id)));
create policy office_presence_self_insert on public.office_presence for insert to authenticated with check(user_id=auth.uid() and (company_id is null or public.is_staff(company_id)));
create policy office_presence_self_update on public.office_presence for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and (company_id is null or public.is_staff(company_id)));

create table public.daily_reports(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 company_id uuid references public.companies(id) on delete cascade, report_date date not null default current_date,
 focus text check(char_length(focus)<=1000), accomplished text check(char_length(accomplished)<=8000),
 unfinished text check(char_length(unfinished)<=4000), blockers text check(char_length(blockers)<=4000),
 tomorrow text check(char_length(tomorrow)<=4000), checked_in_at timestamptz, checked_out_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique nulls not distinct(user_id,company_id,report_date));
create index daily_reports_company_date on public.daily_reports(company_id,report_date desc);
alter table public.daily_reports enable row level security;
create policy daily_reports_read on public.daily_reports for select to authenticated using(user_id=auth.uid() or public.is_hq() or (company_id is not null and public.can_approve(company_id)));
create policy daily_reports_insert on public.daily_reports for insert to authenticated with check(user_id=auth.uid() and (company_id is null or public.is_staff(company_id)));
create policy daily_reports_update on public.daily_reports for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and (company_id is null or public.is_staff(company_id)));

create table public.office_decisions(
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 title text not null check(char_length(title) between 3 and 200), body text not null check(char_length(body) between 1 and 20000),
 status text not null default 'active' check(status in ('active','superseded','archived')),
 created_by uuid not null references auth.users(id) on delete cascade, task_id uuid references public.tasks(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index office_decisions_company on public.office_decisions(company_id,created_at desc);
alter table public.office_decisions enable row level security;
create policy office_decisions_read on public.office_decisions for select to authenticated using(public.is_staff(company_id));
create policy office_decisions_insert on public.office_decisions for insert to authenticated with check(created_by=auth.uid() and public.is_staff(company_id));
create policy office_decisions_update on public.office_decisions for update to authenticated using(created_by=auth.uid() or public.can_approve(company_id)) with check(public.is_staff(company_id));

create table public.github_repositories(
 id uuid primary key default gen_random_uuid(), company_id uuid references public.companies(id) on delete cascade,
 repo text not null check(repo ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$'),
 branch text not null default 'main' check(char_length(branch) between 1 and 200),
 access_level text not null default 'read' check(access_level in ('read','write')),
 connected_by uuid not null references auth.users(id) on delete cascade,
 last_synced_at timestamptz, last_commit_sha text check(char_length(last_commit_sha)<=64),
 created_at timestamptz not null default now(), unique nulls not distinct(company_id,repo));
alter table public.github_repositories enable row level security;
create policy github_repositories_read on public.github_repositories for select to authenticated using(public.is_hq() or (company_id is not null and public.is_staff(company_id)));
create policy github_repositories_write on public.github_repositories for all to authenticated
 using(public.is_hq() or (company_id is not null and public.is_company_admin(company_id)))
 with check((public.is_hq() or (company_id is not null and public.is_company_admin(company_id))) and connected_by=auth.uid());

-- Staff directory incl HQ people, only visible to staff of that company / HQ.
create or replace function public.office_people(cid uuid default null)
returns table(id uuid,name text,company_id uuid,company_name text,role text)
language sql stable security definer set search_path='' as $$
 select distinct p.id, coalesce(nullif(btrim(p.full_name),''),split_part(p.email,'@',1),'Colleague'), m.company_id, c.name, m.role::text
 from public.memberships m join public.profiles p on p.id=m.user_id left join public.companies c on c.id=m.company_id
 where m.role in ('group_owner','group_admin','company_admin','manager','member')
 and (cid is null or m.company_id=cid or m.company_id is null)
 and (public.is_hq() or (cid is not null and public.is_staff(cid)));
$$;
revoke all on function public.office_people(uuid) from public,anon;
grant execute on function public.office_people(uuid) to authenticated;
