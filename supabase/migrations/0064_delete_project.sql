-- Delete project (Samuel, 21 Dec 2026): "delete project when we are done
-- with it and when we see that that project is no longer valid."
-- Soft-delete with restore: the project and its tasks disappear from every
-- list (company, HQ, MCP, office) but nothing is destroyed; the owner/admin
-- can restore it from the Deleted projects section. Who may delete:
-- company projects -> that company's own company_admin only (a read-only
-- co-founder, a write-grant holder, managers and members cannot);
-- HQ/general projects -> the group owner (Samuel) only.
-- Enforced in the RPCs below, in RLS, and by the Batch B read-only guard.

alter table public.projects add column if not exists deleted_at timestamptz;
alter table public.projects add column if not exists deleted_by uuid references auth.users(id) on delete set null;
create index if not exists projects_deleted on public.projects (deleted_at) where deleted_at is not null;

create or replace function public.can_delete_project(p public.projects)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p.scope = 'general' then public.is_group_owner()
              else public.is_real_company_admin(p.company_id) end;
$$;
revoke all on function public.can_delete_project(public.projects) from public, anon;
grant execute on function public.can_delete_project(public.projects) to authenticated, service_role;

-- Reads: live projects as before (0061); deleted projects only for the
-- person who could restore them (company admin / group owner).
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects for select to authenticated
  using ((deleted_at is null
          and ((scope = 'company' and public.is_staff(company_id))
               or (scope = 'general' and public.i_am_staff())))
      or (deleted_at is not null and public.can_delete_project(projects)));

-- Hard delete (direct table delete) tightened from any staff/HQ to the same
-- owner/admin rule. The UI uses soft-delete; this is defence in depth.
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (public.can_delete_project(projects));

-- Nobody flips deleted_at by a plain update; only the RPCs below do.
create or replace function public.guard_project_soft_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.deleted_at is distinct from old.deleted_at
      or new.deleted_by is distinct from old.deleted_by)
     and coalesce(current_setting('adith.project_delete_rpc', true), '') <> '1' then
    raise exception 'Use Delete project so the deletion is confirmed, notified and restorable.'
      using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists projects_soft_delete_guard on public.projects;
create trigger projects_soft_delete_guard before update on public.projects
  for each row execute function public.guard_project_soft_delete();

create or replace function public.delete_project(p_id uuid, p_confirm_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pr public.projects%rowtype; n_tasks int;
begin
  select * into pr from public.projects where id = p_id;
  if not found or pr.deleted_at is not null then
    raise exception 'Project not found.' using errcode = 'P0002';
  end if;
  if not public.can_delete_project(pr) then
    raise exception 'Only % can delete this project.',
      case when pr.scope = 'general' then 'the group owner'
           else 'this company''s own admin' end using errcode = '42501';
  end if;
  if btrim(coalesce(p_confirm_name, '')) <> pr.name then
    raise exception 'Type the project name exactly to confirm deletion.';
  end if;
  select count(*) into n_tasks from public.tasks where project_id = pr.id;
  perform set_config('adith.project_delete_rpc', '1', true);
  update public.projects set deleted_at = now(), deleted_by = auth.uid() where id = pr.id;
  perform public.log_event('project.deleted', 'project', pr.id::text, pr.company_id,
    jsonb_build_object('name', pr.name, 'scope', pr.scope, 'tasks', n_tasks, 'soft', true));
  if pr.scope = 'general' then
    perform public.notify_all_staff('projects', 'HQ project deleted',
      pr.name || ' was deleted by ' || public.person_name(auth.uid()) || '. It can be restored from Deleted projects in HQ.',
      '/projects', auth.uid(), '/hq/projects');
  else
    perform public.notify_company(pr.company_id, 'projects', 'Project deleted',
      pr.name || ' was deleted by ' || public.person_name(auth.uid()) || '. It can be restored from Deleted projects.',
      '/projects', auth.uid());
  end if;
  return jsonb_build_object('deleted', true, 'id', pr.id, 'name', pr.name, 'tasks_hidden', n_tasks, 'restorable', true);
end $$;
revoke all on function public.delete_project(uuid, text) from public, anon;
grant execute on function public.delete_project(uuid, text) to authenticated;

create or replace function public.restore_project(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pr public.projects%rowtype;
begin
  select * into pr from public.projects where id = p_id;
  if not found or pr.deleted_at is null then
    raise exception 'Deleted project not found.' using errcode = 'P0002';
  end if;
  if not public.can_delete_project(pr) then
    raise exception 'Only % can restore this project.',
      case when pr.scope = 'general' then 'the group owner'
           else 'this company''s own admin' end using errcode = '42501';
  end if;
  perform set_config('adith.project_delete_rpc', '1', true);
  update public.projects set deleted_at = null, deleted_by = null where id = pr.id;
  perform public.log_event('project.restored', 'project', pr.id::text, pr.company_id,
    jsonb_build_object('name', pr.name, 'scope', pr.scope));
  if pr.scope = 'general' then
    perform public.notify_all_staff('projects', 'HQ project restored',
      pr.name || ' was restored by ' || public.person_name(auth.uid()) || '.',
      '/projects', auth.uid(), '/hq/projects');
  else
    perform public.notify_company(pr.company_id, 'projects', 'Project restored',
      pr.name || ' was restored by ' || public.person_name(auth.uid()) || '.',
      '/projects', auth.uid());
  end if;
  return jsonb_build_object('restored', true, 'id', pr.id, 'name', pr.name);
end $$;
revoke all on function public.restore_project(uuid) from public, anon;
grant execute on function public.restore_project(uuid) to authenticated;

-- Tasks of a deleted project disappear with it (office tasks with no
-- project are untouched). Comments follow via can_see_task.
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated
  using (public.is_staff(company_id)
         and public.can_see_department_task(company_id, department_id, assignee_id)
         and (project_id is null or exists (
           select 1 from public.projects p where p.id = tasks.project_id and p.deleted_at is null)));

create or replace function public.can_see_task(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tasks t where t.id = tid
                 and public.is_staff(t.company_id)
                 and public.can_see_department_task(t.company_id, t.department_id, t.assignee_id)
                 and (t.project_id is null or exists (
                   select 1 from public.projects p where p.id = t.project_id and p.deleted_at is null)));
$$;

-- MCP: deleted projects vanish from list/get; delete_project tool is
-- confirm-first (registered below) and the token owner must pass the same
-- owner/admin rule. A Sephry-restricted token can only touch Sephry.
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
    where p.deleted_at is null
      and ((p.scope = 'company' and p.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)))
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
  where p.id = p_id and p.deleted_at is null
    and ((p.scope = 'company' and p.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict)))
      or (p.scope = 'general' and a.o_restrict is null
          and exists (select 1 from public.memberships m where m.user_id = a.o_uid and m.company_id is null and m.role in ('group_owner','group_admin'))));
  return r;
end $$;

create or replace function public.mcp_delete_project(p_hash text, p_id uuid, p_confirm_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; pr public.projects%rowtype; n_tasks int; allowed boolean;
begin
  select * into a from public.mcp_auth(p_hash);
  select * into pr from public.projects where id = p_id and deleted_at is null;
  if not found then raise exception 'Project not found.'; end if;
  if pr.scope = 'company' and pr.company_id not in (select public.mcp_companies(a.o_uid, a.o_restrict)) then
    raise exception 'Project not found.';
  end if;
  allowed := case when pr.scope = 'general'
    then a.o_restrict is null and exists (select 1 from public.memberships m
           where m.user_id = a.o_uid and m.company_id is null and m.role = 'group_owner')
    else exists (select 1 from public.memberships m
           where m.user_id = a.o_uid and m.company_id = pr.company_id and m.role = 'company_admin') end;
  if not allowed then
    raise exception 'Not allowed: only % can delete this project.',
      case when pr.scope = 'general' then 'the group owner' else 'that company''s own admin' end;
  end if;
  if btrim(coalesce(p_confirm_name, '')) <> pr.name then
    raise exception 'Type the project name exactly to confirm deletion.';
  end if;
  select count(*) into n_tasks from public.tasks where project_id = pr.id;
  perform set_config('adith.project_delete_rpc', '1', true);
  update public.projects set deleted_at = now(), deleted_by = a.o_uid where id = pr.id;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, pr.company_id, 'project.deleted', 'project', pr.id::text,
          jsonb_build_object('name', pr.name, 'scope', pr.scope, 'tasks', n_tasks, 'soft', true, 'via', 'mcp', 'token', a.o_token));
  if pr.scope = 'general' then
    perform public.notify_all_staff('projects', 'HQ project deleted',
      pr.name || ' was deleted by ' || public.person_name(a.o_uid) || '. It can be restored from Deleted projects in HQ.',
      '/projects', a.o_uid, '/hq/projects');
  else
    perform public.notify_company(pr.company_id, 'projects', 'Project deleted',
      pr.name || ' was deleted by ' || public.person_name(a.o_uid) || '. It can be restored from Deleted projects.',
      '/projects', a.o_uid);
  end if;
  return jsonb_build_object('deleted', true, 'verified', true, 'id', pr.id, 'name', pr.name,
    'tasks_hidden', n_tasks, 'restorable', true);
end $$;
revoke all on function public.mcp_delete_project(text, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_delete_project(text, uuid, text) to service_role;

update public.ai_settings set value = value || '{
  "delete_project": {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]}
}'::jsonb where key = 'tools';
update public.ai_settings
   set value = jsonb_set(value, '{confirm_tools}',
       case when value -> 'confirm_tools' @> '["delete_project"]'::jsonb
            then value -> 'confirm_tools'
            else (value -> 'confirm_tools') || '["delete_project"]'::jsonb end)
 where key = 'escalation';
