-- HQ projects vs company projects (Samuel, 21 Dec 2026): projects created
-- in a private company must not show in HQ. HQ projects are only the ones
-- the three co-founders and their team run together. Same scope shape as
-- general meetings (0054): scope='company' (every existing project,
-- company_id set, unchanged) or scope='general' (company_id null, HQ).
-- Existing projects are NOT moved or deleted: all four live projects are
-- Sephry-tagged, so they stay Sephry projects and simply stop listing in
-- HQ. Company projects remain visible inside their company, including to
-- a read-only co-founder who enters that company (Batch B unchanged).
alter table public.projects
  add column if not exists scope text not null default 'company'
    check (scope in ('company', 'general'));
alter table public.projects alter column company_id drop not null;
alter table public.projects drop constraint if exists projects_scope_company;
alter table public.projects
  add constraint projects_scope_company check ((scope = 'general') = (company_id is null));
create index if not exists projects_scope_created on public.projects (scope, created_at desc);

drop policy if exists projects_staff on public.projects;
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects for select to authenticated
  using ((scope = 'company' and public.is_staff(company_id))
      or (scope = 'general' and public.i_am_staff()));
drop policy if exists projects_write on public.projects;
create policy projects_write on public.projects for insert to authenticated
  with check ((scope = 'company' and public.is_staff(company_id))
           or (scope = 'general' and public.is_hq()));
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using ((scope = 'company' and public.is_staff(company_id))
      or (scope = 'general' and public.is_hq()))
  with check ((scope = 'company' and public.is_staff(company_id))
           or (scope = 'general' and public.is_hq()));
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using ((scope = 'company' and public.is_staff(company_id))
      or (scope = 'general' and public.is_hq()));

-- Tasks and comments under an HQ/general project have no company.
alter table public.tasks alter column company_id drop not null;
alter table public.task_comments alter column company_id drop not null;

create or replace function public.tasks_set_company() returns trigger language plpgsql security definer set search_path='' as $$
declare proj_scope text;
begin
  if new.project_id is not null then
    select company_id, scope into new.company_id, proj_scope from public.projects where id=new.project_id;
    if not found then raise exception 'unknown project'; end if;
  end if;
  if new.company_id is null and coalesce(proj_scope,'company') <> 'general' then
    raise exception 'company required';
  end if;
  if new.department_id is not null and not exists(select 1 from public.departments d where d.id=new.department_id and d.company_id=new.company_id) then raise exception 'department not in company'; end if;
  if new.assignee_id is not null and not exists(select 1 from public.memberships m where m.user_id=new.assignee_id and ((new.company_id is not null and m.company_id=new.company_id and m.role in ('company_admin','manager','member')) or (m.company_id is null and m.role in ('group_owner','group_admin')) or (new.company_id is null and m.role in ('company_admin','manager','member')))) then raise exception 'assignee is not staff of this company'; end if;
  new.updated_at=now();
  if new.status='done' and (tg_op='INSERT' or old.status<>'done') then new.completed_at=now(); elsif new.status<>'done' then new.completed_at=null; end if;
  return new;
end $$;

create or replace function public.task_comments_set_company() returns trigger language plpgsql security definer set search_path='' as $$
begin
  select company_id into new.company_id from public.tasks where id=new.task_id;
  if not found then raise exception 'unknown task'; end if;
  return new;
end $$;

-- MCP: company projects stay inside their company scope (a Sephry-restricted
-- token sees Sephry projects, never other companies'). HQ/general projects
-- appear only for an unrestricted token whose owner is HQ, labelled 'hq'.
create or replace function public.mcp_projects(p_hash text, p_company text default null, p_status text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'company', x->>'name') from (
    select jsonb_build_object('id', p.id, 'name', p.name, 'company', coalesce(c.slug,'hq'), 'scope', p.scope, 'status', p.status, 'description', left(p.description, 400),
      'tasks_done', (select count(*) from public.tasks t where t.project_id = p.id and t.status = 'done'),
      'tasks_total', (select count(*) from public.tasks t where t.project_id = p.id), 'github_repo', p.github_repo) as x
    from public.projects p left join public.companies c on c.id = p.company_id
    where ((p.scope = 'company' and p.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)))
        or (p.scope = 'general' and p_company is null and a.o_restrict is null
            and exists (select 1 from public.memberships m where m.user_id = a.o_uid and m.company_id is null and m.role in ('group_owner','group_admin'))))
      and (p_status is null or p.status::text = p_status)
    limit 100) q), '[]'::jsonb);
end $$;

create or replace function public.mcp_project(p_hash text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select jsonb_build_object('id', p.id, 'name', p.name, 'company', coalesce(c.slug,'hq'), 'scope', p.scope, 'status', p.status, 'description', left(p.description, 2000), 'github_repo', p.github_repo,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date) order by t.created_at)
        from public.tasks t where t.project_id = p.id), '[]'::jsonb)) into r
  from public.projects p left join public.companies c on c.id = p.company_id
  where p.id = p_id
    and ((p.scope = 'company' and p.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict)))
      or (p.scope = 'general' and a.o_restrict is null
          and exists (select 1 from public.memberships m where m.user_id = a.o_uid and m.company_id is null and m.role in ('group_owner','group_admin'))));
  return r;
end $$;
