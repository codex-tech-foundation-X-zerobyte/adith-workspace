-- MCP upgrade (Samuel, 2026-12-20): an assistant can fetch the tasks assigned to its token owner and submit
-- one with a note, so Mirabel can handle Samuel's Sephry task submission. Also fixes list_tasks hiding
-- office tasks that have no project (0045 made project optional, the old query inner-joined projects).
-- Same rules as every MCP tool: the token is checked in the database, company scope comes from the token,
-- writes need a read_write token, and every call is audit-logged by the endpoint.

-- list_tasks: project-less tasks included, assignee/description/priority now returned.
create or replace function public.mcp_tasks(p_hash text, p_company text default null, p_filter text default 'open') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_filter not in ('open','overdue','due_soon') then raise exception 'unknown filter'; end if;
  return coalesce((select jsonb_agg(x order by x->>'due_date' nulls last, x->>'title') from (
    select jsonb_build_object('id', t.id, 'title', t.title, 'description', left(t.description, 1000),
      'status', t.status, 'priority', t.priority, 'due_date', t.due_date, 'project', p.name, 'company', c.slug,
      'assignee', (select coalesce(nullif(pr.full_name,''), pr.email) from public.profiles pr where pr.id = t.assignee_id),
      'mine', t.assignee_id = a.o_uid) as x
    from public.tasks t left join public.projects p on p.id = t.project_id join public.companies c on c.id = t.company_id
    where t.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)) and t.status <> 'done'
      and (p_filter = 'open' or (p_filter = 'overdue' and t.due_date < current_date) or (p_filter = 'due_soon' and t.due_date between current_date and current_date + 7))
    limit 100) q), '[]'::jsonb);
end $$;

-- my_tasks: only tasks assigned to the token owner, inside the token's company scope.
create function public.mcp_my_tasks(p_hash text, p_company text default null, p_filter text default 'open') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_filter not in ('open','overdue','due_soon','all') then raise exception 'unknown filter'; end if;
  return coalesce((select jsonb_agg(x order by x->>'due_date' nulls last, x->>'title') from (
    select jsonb_build_object('id', t.id, 'title', t.title, 'description', left(t.description, 2000),
      'status', t.status, 'priority', t.priority, 'due_date', t.due_date, 'project', p.name, 'company', c.slug,
      'created_by', (select coalesce(nullif(pr.full_name,''), pr.email) from public.profiles pr where pr.id = t.created_by),
      'created_at', t.created_at, 'completed_at', t.completed_at) as x
    from public.tasks t left join public.projects p on p.id = t.project_id join public.companies c on c.id = t.company_id
    where t.assignee_id = a.o_uid
      and t.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
      and (p_filter = 'all' or t.status <> 'done')
      and (p_filter in ('open','all') or (p_filter = 'overdue' and t.due_date < current_date)
           or (p_filter = 'due_soon' and t.due_date between current_date and current_date + 7))
    limit 100) q), '[]'::jsonb);
end $$;

-- submit_task: the owner submits their own assigned task with a note. The note lands as a task comment
-- under the owner's name, the status moves (done by default, doing for a progress submission), and the
-- result is read back before it is returned. Tasks assigned to anyone else answer "task not found".
create function public.mcp_submit_task(p_hash text, p_task uuid, p_note text, p_status text default 'done') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; t public.tasks%rowtype; note text := btrim(coalesce(p_note,'')); cid uuid; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if p_status not in ('doing','done') then raise exception 'status must be doing or done'; end if;
  if char_length(note) not between 1 and 4000 then raise exception 'note must be 1 to 4000 characters'; end if;
  select * into t from public.tasks
   where id = p_task and assignee_id = a.o_uid
     and company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
   for update;
  if not found then raise exception 'task not found'; end if;
  insert into public.task_comments (task_id, company_id, author_id, body)
  values (t.id, t.company_id, a.o_uid, note) returning id into cid;
  update public.tasks set status = p_status::public.task_status where id = t.id;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, t.company_id, 'task.submitted_by_ai', 'task', t.id::text,
          jsonb_build_object('title', t.title, 'status', p_status, 'token', a.o_token));
  select jsonb_build_object('id', t2.id, 'title', t2.title, 'status', t2.status,
           'completed_at', t2.completed_at, 'comment_id', cid, 'verified', true) into r
    from public.tasks t2 where t2.id = t.id and t2.status::text = p_status
     and exists (select 1 from public.task_comments tc where tc.id = cid and tc.task_id = t.id);
  if r is null then raise exception 'task not found'; end if;
  return r;
end $$;

revoke all on function public.mcp_my_tasks, public.mcp_submit_task from public;
grant execute on function public.mcp_my_tasks, public.mcp_submit_task to anon, authenticated, service_role;

-- the two new tools sit under the same HQ switches, autonomy level and role rules as the older tools
update public.ai_settings set value = value || '{
  "my_tasks":   {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "submit_task":{"enabled":true,"kind":"execute","roles":["staff","hr","hq"]}
}'::jsonb where key = 'tools';
