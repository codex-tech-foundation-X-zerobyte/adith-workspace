-- MCP create_project (Samuel, 27 Dec 2026): Mirabel could add tasks to
-- existing Sephry projects but could not create a new project entry, so
-- Sephry Lead Engine and Zerobyte Shield had no project in the workspace.
-- Same rules as every MCP write: read_write token, token company scope
-- (mcp_company_id), can_write_company_for (a read-only co-founder cannot
-- create in another company), HQ tool switch, audit log, company notified.
-- Company projects only: HQ/general projects stay a workspace-UI action.
-- Duplicate-safe: a live project with the same name in that company is
-- returned as-is (created=false) instead of making a second copy.

create or replace function public.mcp_create_project(
  p_hash text, p_company text default null, p_name text default null,
  p_description text default null, p_status text default 'planning')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; pid uuid; nm text := btrim(coalesce(p_name, ''));
  descr text := nullif(btrim(coalesce(p_description, '')), '');
  st text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'planning');
  existing public.projects%rowtype;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if char_length(nm) not between 2 and 140 then
    raise exception 'name must be 2 to 140 characters'; end if;
  if descr is not null and char_length(descr) > 2000 then
    raise exception 'description must be at most 2000 characters'; end if;
  if st not in ('planning', 'active', 'on_hold', 'done') then
    raise exception 'unknown status'; end if;
  cid := public.mcp_company_id(a.o_uid, a.o_restrict, p_company);
  if not public.can_write_company_for(a.o_uid, cid) then
    raise exception 'you are read-only in this company, so you cannot create projects here'; end if;
  select * into existing from public.projects
   where company_id = cid and scope = 'company' and deleted_at is null
     and lower(name) = lower(nm) limit 1;
  if found then
    return jsonb_build_object('created', false, 'verified', true, 'id', existing.id,
      'name', existing.name, 'status', existing.status,
      'company', (select slug from public.companies where id = cid),
      'message', 'A project with this name already exists in this company, so no duplicate was created.');
  end if;
  insert into public.projects (company_id, scope, name, description, status, owner_id)
  values (cid, 'company', nm, descr, st::public.project_status, a.o_uid)
  returning id into pid;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, cid, 'project.created_by_ai', 'project', pid::text,
          jsonb_build_object('name', nm, 'status', st, 'via', 'mcp', 'token', a.o_token));
  perform public.notify_company(cid, 'projects', 'Project created',
    nm || ' was created by ' || public.person_name(a.o_uid) || ' (through Mirabel).',
    '/projects', a.o_uid);
  return jsonb_build_object('created', true, 'verified',
    exists (select 1 from public.projects where id = pid and deleted_at is null),
    'id', pid, 'name', nm, 'status', st,
    'company', (select slug from public.companies where id = cid));
end $$;
revoke all on function public.mcp_create_project(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.mcp_create_project(text, text, text, text, text) to service_role;

update public.ai_settings set value = value || '{
  "create_project": {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]}
}'::jsonb where key = 'tools';
