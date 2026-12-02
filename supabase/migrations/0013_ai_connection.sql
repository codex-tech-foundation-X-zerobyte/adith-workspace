-- AI connection (MCP): staff create personal access tokens so their own AI assistant can read, and optionally update, the
-- same data they can see. A token is shown once and only its hash is stored. Every tool checks the token and the person's
-- current company access inside the database, so a token can never reach more than its owner could.
create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  prefix text not null check (char_length(prefix) between 4 and 12),
  scope text not null check (scope in ('read','read_write')),
  company_id uuid references public.companies(id) on delete cascade,   -- null = every company the person can see
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.api_tokens (user_id);

alter table public.api_tokens enable row level security;
create policy tokens_read on public.api_tokens for select to authenticated using (user_id = auth.uid());
create policy tokens_create on public.api_tokens for insert to authenticated
  with check (user_id = auth.uid() and revoked_at is null and last_used_at is null
    and expires_at > now() and expires_at <= now() + interval '366 days'
    and (public.is_hq() or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.role not in ('client','vendor'))));
create policy tokens_remove on public.api_tokens for delete to authenticated using (user_id = auth.uid());

-- at most 10 live tokens per person; creation is audited
create function public.api_tokens_after_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.api_tokens t where t.user_id = new.user_id and t.revoked_at is null and t.expires_at > now()) > 10 then
    raise exception 'too many active tokens'; end if;
  perform public.log_event('api_token.created','api_token',new.id::text,new.company_id,jsonb_build_object('name',new.name,'scope',new.scope));
  return new;
end $$;
create trigger api_tokens_ai after insert on public.api_tokens for each row execute function public.api_tokens_after_insert();

create function public.revoke_api_token(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.api_tokens%rowtype;
begin
  select * into t from public.api_tokens where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'not allowed'; end if;
  update public.api_tokens set revoked_at = now() where id = p_id and revoked_at is null;
  perform public.log_event('api_token.revoked','api_token',p_id::text,t.company_id,jsonb_build_object('name',t.name));
end $$;
revoke all on function public.revoke_api_token from public, anon;
grant execute on function public.revoke_api_token to authenticated;

-- ---------- helpers used by the tools (not callable by visitors) ----------
create function public.mcp_auth(p_hash text, out o_uid uuid, out o_scope text, out o_restrict uuid, out o_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  select t.user_id, t.scope, t.company_id, t.id into o_uid, o_scope, o_restrict, o_token
  from public.api_tokens t where t.token_hash = p_hash and t.revoked_at is null and t.expires_at > now();
  if o_uid is null then raise exception 'invalid token'; end if;
  -- the owner must still be staff somewhere, or at HQ
  if not exists (select 1 from public.memberships m where m.user_id = o_uid and m.role not in ('client','vendor')) then
    raise exception 'invalid token'; end if;
  update public.api_tokens set last_used_at = now() where id = o_token and (last_used_at is null or last_used_at < now() - interval '1 minute');
end $$;
revoke all on function public.mcp_auth from public, anon, authenticated;

create function public.mcp_companies(p_uid uuid, p_restrict uuid, p_slug text default null) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.companies c
  where (exists (select 1 from public.memberships m where m.user_id = p_uid and m.company_id is null and m.role in ('group_owner','group_admin'))
         or exists (select 1 from public.memberships m where m.user_id = p_uid and m.company_id = c.id and m.role not in ('client','vendor')))
    and (p_restrict is null or c.id = p_restrict)
    and (p_slug is null or c.slug = p_slug);
$$;
revoke all on function public.mcp_companies from public, anon, authenticated;

-- ---------- read tools ----------
create function public.mcp_whoami(p_hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select jsonb_build_object(
    'name', (select coalesce(nullif(p.full_name,''), p.email) from public.profiles p where p.id = a.o_uid),
    'access', a.o_scope,
    'restricted_to_one_company', a.o_restrict is not null,
    'companies', coalesce((select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.name)
       from public.companies c where c.id in (select public.mcp_companies(a.o_uid, a.o_restrict))), '[]'::jsonb)) into r;
  return r;
end $$;

create function public.mcp_projects(p_hash text, p_company text default null, p_status text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'company', x->>'name') from (
    select jsonb_build_object('id', p.id, 'name', p.name, 'company', c.slug, 'status', p.status, 'description', left(p.description, 400),
      'tasks_done', (select count(*) from public.tasks t where t.project_id = p.id and t.status = 'done'),
      'tasks_total', (select count(*) from public.tasks t where t.project_id = p.id), 'github_repo', p.github_repo) as x
    from public.projects p join public.companies c on c.id = p.company_id
    where p.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)) and (p_status is null or p.status::text = p_status)
    limit 100) q), '[]'::jsonb);
end $$;

create function public.mcp_project(p_hash text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select jsonb_build_object('id', p.id, 'name', p.name, 'company', c.slug, 'status', p.status, 'description', left(p.description, 2000), 'github_repo', p.github_repo,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date) order by t.created_at)
        from public.tasks t where t.project_id = p.id), '[]'::jsonb)) into r
  from public.projects p join public.companies c on c.id = p.company_id
  where p.id = p_id and p.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  return r;   -- null when the project does not exist or is not visible to this person
end $$;

create function public.mcp_tasks(p_hash text, p_company text default null, p_filter text default 'open') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_filter not in ('open','overdue','due_soon') then raise exception 'unknown filter'; end if;
  return coalesce((select jsonb_agg(x order by x->>'due_date' nulls last, x->>'title') from (
    select jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date, 'project', p.name, 'company', c.slug) as x
    from public.tasks t join public.projects p on p.id = t.project_id join public.companies c on c.id = t.company_id
    where t.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)) and t.status <> 'done'
      and (p_filter = 'open' or (p_filter = 'overdue' and t.due_date < current_date) or (p_filter = 'due_soon' and t.due_date between current_date and current_date + 7))
    limit 100) q), '[]'::jsonb);
end $$;

create function public.mcp_approvals(p_hash text, p_company text default null, p_status text default 'pending') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_status not in ('pending','approved','rejected','cancelled') then raise exception 'unknown status'; end if;
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', ap.id, 'title', ap.title, 'details', left(ap.details, 500), 'status', ap.status, 'company', c.slug, 'created_at', ap.created_at) as x
    from public.approvals ap join public.companies c on c.id = ap.company_id
    where ap.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)) and ap.status::text = p_status limit 50) q), '[]'::jsonb);
end $$;

create function public.mcp_meetings(p_hash text, p_company text default null, p_upcoming boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'starts_at') from (
    select jsonb_build_object('id', m.id, 'title', m.title, 'starts_at', m.starts_at, 'minutes', m.duration_min, 'location', m.location, 'agenda', left(m.agenda, 500), 'company', c.slug) as x
    from public.meetings m join public.companies c on c.id = m.company_id
    where m.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
      and ((p_upcoming and m.starts_at + make_interval(mins => m.duration_min) >= now()) or (not p_upcoming and m.starts_at < now()))
    order by case when p_upcoming then m.starts_at end asc, case when not p_upcoming then m.starts_at end desc limit 30) q), '[]'::jsonb);
end $$;

-- ---------- write tools (only for tokens created with read and update access) ----------
create function public.mcp_add_task(p_hash text, p_project uuid, p_title text, p_due date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; pr public.projects%rowtype; tid uuid; ti text := btrim(coalesce(p_title,''));
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if char_length(ti) not between 1 and 200 then raise exception 'title must be 1 to 200 characters'; end if;
  select * into pr from public.projects where id = p_project and company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'project not found'; end if;
  insert into public.tasks (project_id, company_id, title, due_date) values (pr.id, pr.company_id, ti, p_due) returning id into tid;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, pr.company_id, 'task.created_by_ai', 'task', tid::text, jsonb_build_object('title', ti, 'token', a.o_token));
  return jsonb_build_object('id', tid, 'project', pr.name);
end $$;

create function public.mcp_set_task_status(p_hash text, p_task uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; t public.tasks%rowtype;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  select * into t from public.tasks where id = p_task and company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'task not found'; end if;
  update public.tasks set status = p_status::public.task_status where id = p_task;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, t.company_id, 'task.updated_by_ai', 'task', p_task::text, jsonb_build_object('title', t.title, 'status', p_status, 'token', a.o_token));
  return jsonb_build_object('id', p_task, 'status', p_status);
end $$;

-- the endpoint has no signed-in session, so visitors may call the tools; each one refuses anything without a valid token
revoke all on function public.mcp_whoami, public.mcp_projects, public.mcp_project, public.mcp_tasks, public.mcp_approvals,
  public.mcp_meetings, public.mcp_add_task, public.mcp_set_task_status from public;
grant execute on function public.mcp_whoami, public.mcp_projects, public.mcp_project, public.mcp_tasks, public.mcp_approvals,
  public.mcp_meetings, public.mcp_add_task, public.mcp_set_task_status to anon, authenticated, service_role;
