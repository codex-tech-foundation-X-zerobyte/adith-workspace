-- Access model (Samuel, 21 Dec 2026, Batch B): co-founders are READ-ONLY in
-- each other's companies. HQ still reads every company, but writing in a
-- company needs a staff membership there, or a read+write grant from that
-- company's own admin (revocable). Workers keep access only to their own
-- company (existing RLS, retested). Worker IDs: every person gets a
-- company-prefixed ID they can sign in with (email sign-in still works).
-- Additive only. Invite-link expiry is auth config (mailer_otp_exp=86400),
-- set through the Management API, not SQL.


create table if not exists public.company_write_grants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null
);
create unique index if not exists company_write_grants_active
  on public.company_write_grants (company_id, user_id) where revoked_at is null;
alter table public.company_write_grants enable row level security;
drop policy if exists company_write_grants_read on public.company_write_grants;
create policy company_write_grants_read on public.company_write_grants
  for select to authenticated
  using (user_id = auth.uid() or public.is_hq()
         or exists (select 1 from public.memberships m
                    where m.user_id = auth.uid() and m.company_id = company_write_grants.company_id
                      and m.role = 'company_admin'));
-- ---------- who may write in a company ----------
create or replace function public.can_write_company_for(uid uuid, cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select cid is not null and (
    exists (select 1 from public.memberships m
            where m.user_id = uid and m.company_id = cid
              and m.role in ('company_admin','manager','member'))
    or exists (select 1 from public.company_write_grants g
               where g.user_id = uid and g.company_id = cid and g.revoked_at is null));
$$;

-- No direct insert/update/delete policies: grants change only through the
-- two functions below, so a grant can never be self-issued.

create or replace function public.can_write_company(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_write_company_for(auth.uid(), cid);
$$;
-- A real company admin of this company (membership), not HQ-by-itself and
-- not a write grant. Only they manage people and grants in the company.
create or replace function public.is_real_company_admin(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.user_id = auth.uid() and m.company_id = cid and m.role = 'company_admin');
$$;
create or replace function public.founder_readonly(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select cid is not null and public.is_hq() and not public.can_write_company(cid);
$$;
revoke all on function public.can_write_company_for(uuid, uuid) from public, anon;
grant execute on function public.can_write_company_for(uuid, uuid) to authenticated, service_role;
revoke all on function public.can_write_company(uuid), public.is_real_company_admin(uuid), public.founder_readonly(uuid) from public, anon;
grant execute on function public.can_write_company(uuid), public.is_real_company_admin(uuid), public.founder_readonly(uuid) to authenticated, service_role;

-- Owner grant / revoke. The granter must be a real admin of the company;
-- the grantee must be an HQ co-founder who is not already staff there.
create or replace function public.grant_company_write(p_company uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_real_company_admin(p_company) then
    raise exception 'Only this company''s own admin can grant write access here.' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'You already write in your own company.'; end if;
  if not exists (select 1 from public.memberships m where m.user_id = p_user
                 and m.company_id is null and m.role in ('group_owner','group_admin')) then
    raise exception 'Write grants are for HQ co-founders. Invite other people as staff instead.';
  end if;
  insert into public.company_write_grants (company_id, user_id, granted_by)
  values (p_company, p_user, auth.uid())
  on conflict (company_id, user_id) where revoked_at is null do nothing;
  perform public.log_event('company.write_granted', 'user', p_user::text, p_company, '{}'::jsonb);
end $$;
create or replace function public.revoke_company_write(p_company uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_real_company_admin(p_company) then
    raise exception 'Only this company''s own admin can revoke write access here.' using errcode = '42501';
  end if;
  update public.company_write_grants
     set revoked_at = now(), revoked_by = auth.uid()
   where company_id = p_company and user_id = p_user and revoked_at is null;
  perform public.log_event('company.write_revoked', 'user', p_user::text, p_company, '{}'::jsonb);
end $$;
revoke all on function public.grant_company_write(uuid, uuid), public.revoke_company_write(uuid, uuid) from public, anon;
grant execute on function public.grant_company_write(uuid, uuid), public.revoke_company_write(uuid, uuid) to authenticated;

-- Samuel is Sephry's founder but only held the HQ group_owner row; the model
-- (0047) is company_admin of your own main company. Add that row so his
-- Sephry write access survives the read-only rule. Nobody else is touched:
-- Ekpo's account currently has no memberships, and granting him Sterling +
-- HQ stays Samuel's own invite action (identity not assumed here).
insert into public.memberships (user_id, company_id, role)
select m.user_id, c.id, 'company_admin'
from public.memberships m, public.companies c
where m.company_id is null and m.role = 'group_owner' and c.slug = 'sephry-tech'
  and not exists (select 1 from public.memberships x
                  where x.user_id = m.user_id and x.company_id = c.id);

-- ---------- read-only guard ----------
-- One trigger on every company-scoped staff table. It fires for direct RLS
-- writes AND security-definer RPCs (auth.uid() is still the caller there).
-- Service-role/system writes (auth.uid() null: invite function, MCP token
-- functions, monitor ingest, notifications) are governed by their own
-- checks; MCP write tools get an explicit can_write check below.
-- Modes: 'company' = row.company_id; 'id' = companies row itself;
-- 'membership' = people management (real admin only, plus group-owner
-- bootstrap while a company has no admin yet, e.g. Sterling today);
-- 'insert_company' = guard inserts only (own tokens stay revocable);
-- 'parent:table:fk' = company comes from the parent row.
create or replace function public.guard_founder_readonly()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  mode text := tg_argv[0];
  rowj jsonb := to_jsonb(coalesce(new, old));
  cid uuid;
  parent text[];
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if mode = 'id' then
    if tg_op = 'INSERT' then return new; end if; -- HQ may create a company
    if tg_op = 'DELETE' and not public.is_group_owner() then
      raise exception 'Only the group owner can delete a company.' using errcode = '42501';
    end if;
    cid := (rowj ->> 'id')::uuid;
  elsif mode = 'membership' then
    cid := (rowj ->> 'company_id')::uuid;
    if cid is null then return coalesce(new, old); end if; -- HQ rows: 0047 policies
    if public.is_real_company_admin(cid) then return coalesce(new, old); end if;
    if public.is_group_owner() and not exists (
         select 1 from public.memberships m
         where m.company_id = cid and m.role = 'company_admin') then
      return coalesce(new, old); -- bootstrap: company has no admin yet
    end if;
    raise exception 'Read-only here: only this company''s own admin manages its people. Ask the company owner for write access or a staff invite.'
      using errcode = '42501';
  elsif mode like 'parent:%' then
    parent := string_to_array(mode, ':');
    execute format('select company_id from public.%I where id = $1', parent[2])
      into cid using (rowj ->> parent[3])::uuid;
  else
    if mode = 'insert_company' and tg_op <> 'INSERT' then return coalesce(new, old); end if;
    cid := (rowj ->> 'company_id')::uuid;
  end if;
  if cid is not null and public.founder_readonly(cid) then
    raise exception 'Read-only here: co-founders can view this company but not change anything. Ask the company owner to grant write access or invite you as staff.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'achievements','approvals','channels','client_request_replies','client_requests',
    'daily_reports','department_records','departments','documents','finance_budgets',
    'finance_members','finance_renewals','finance_requests','github_repositories',
    'hr_leave_requests','hr_members','hr_onboarding','job_openings','meeting_actions',
    'meetings','messages','monitor_projects','office_decisions','office_presence',
    'projects','task_comments','tasks','case_studies','posts','team_members',
    'presentation_sessions']
  loop
    execute format('drop trigger if exists guard_founder_readonly on public.%I', t);
    execute format('create trigger guard_founder_readonly before insert or update or delete on public.%I
                    for each row execute function public.guard_founder_readonly(%L)', t, 'company');
  end loop;
  foreach t in array array['api_tokens','oauth_codes','oauth_refresh_tokens']
  loop
    execute format('drop trigger if exists guard_founder_readonly on public.%I', t);
    execute format('create trigger guard_founder_readonly before insert on public.%I
                    for each row execute function public.guard_founder_readonly(%L)', t, 'insert_company');
  end loop;
end $$;
drop trigger if exists guard_founder_readonly on public.companies;
create trigger guard_founder_readonly before insert or update or delete on public.companies
  for each row execute function public.guard_founder_readonly('id');
drop trigger if exists guard_founder_readonly on public.memberships;
create trigger guard_founder_readonly before insert or update or delete on public.memberships
  for each row execute function public.guard_founder_readonly('membership');
drop trigger if exists guard_founder_readonly on public.membership_departments;
create trigger guard_founder_readonly before insert or update or delete on public.membership_departments
  for each row execute function public.guard_founder_readonly('parent:memberships:membership_id');
drop trigger if exists guard_founder_readonly on public.finance_reviews;
create trigger guard_founder_readonly before insert or update or delete on public.finance_reviews
  for each row execute function public.guard_founder_readonly('parent:finance_requests:request_id');
drop trigger if exists guard_founder_readonly on public.hr_onboarding_tasks;
create trigger guard_founder_readonly before insert or update or delete on public.hr_onboarding_tasks
  for each row execute function public.guard_founder_readonly('parent:hr_onboarding:onboarding_id');
drop trigger if exists guard_founder_readonly on public.job_applications;
create trigger guard_founder_readonly before insert or update or delete on public.job_applications
  for each row execute function public.guard_founder_readonly('parent:job_openings:job_id');
drop trigger if exists guard_founder_readonly on public.recruitment_interviews;
create trigger guard_founder_readonly before insert or update or delete on public.recruitment_interviews
  for each row execute function public.guard_founder_readonly('parent:job_openings:job_id');
drop trigger if exists guard_founder_readonly on public.monitor_keys;
create trigger guard_founder_readonly before insert or update or delete on public.monitor_keys
  for each row execute function public.guard_founder_readonly('parent:monitor_projects:project_id');
drop trigger if exists guard_founder_readonly on public.monitor_notes;
create trigger guard_founder_readonly before insert or update or delete on public.monitor_notes
  for each row execute function public.guard_founder_readonly('parent:monitor_incidents:incident_id');
-- monitor_incidents has no company_id; its project does. Two-hop via notes is
-- covered; incidents themselves are written by ingest (service) and HQ
-- acknowledge actions -- guard those through a dedicated check.
create or replace function public.guard_monitor_incident()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select company_id into cid from public.monitor_projects where id = (to_jsonb(coalesce(new, old)) ->> 'project_id')::uuid;
  if cid is not null and public.founder_readonly(cid) then
    raise exception 'Read-only here: co-founders can view this company but not change anything.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists guard_founder_readonly on public.monitor_incidents;
create trigger guard_founder_readonly before insert or update or delete on public.monitor_incidents
  for each row execute function public.guard_monitor_incident();

-- Documents storage: uploading/deleting files in a read-only company is a
-- write there too. Restrictive policies AND with the existing permissive
-- ones; other buckets are untouched.
drop policy if exists documents_files_readonly_guard on storage.objects;
create policy documents_files_readonly_guard on storage.objects
  as restrictive for insert to authenticated
  with check (bucket_id <> 'documents'
    or (storage.foldername(name))[1] !~ '^[0-9a-f-]{36}$'
    or not public.founder_readonly(((storage.foldername(name))[1])::uuid));
drop policy if exists documents_files_readonly_guard_upd on storage.objects;
create policy documents_files_readonly_guard_upd on storage.objects
  as restrictive for update to authenticated
  using (bucket_id <> 'documents'
    or (storage.foldername(name))[1] !~ '^[0-9a-f-]{36}$'
    or not public.founder_readonly(((storage.foldername(name))[1])::uuid));
drop policy if exists documents_files_readonly_guard_del on storage.objects;
create policy documents_files_readonly_guard_del on storage.objects
  as restrictive for delete to authenticated
  using (bucket_id <> 'documents'
    or (storage.foldername(name))[1] !~ '^[0-9a-f-]{36}$'
    or not public.founder_readonly(((storage.foldername(name))[1])::uuid));

-- MCP write tools run as service role (no auth.uid), so check the token
-- owner explicitly: a founder's assistant is read-only in other companies
-- exactly like the founder, unless the owner granted write.
create or replace function public.mcp_add_task(p_hash text, p_project uuid, p_title text, p_due date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; pr public.projects%rowtype; tid uuid; ti text := btrim(coalesce(p_title,''));
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if char_length(ti) not between 1 and 200 then raise exception 'title must be 1 to 200 characters'; end if;
  select * into pr from public.projects where id = p_project and company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'project not found'; end if;
  if not public.can_write_company_for(a.o_uid, pr.company_id) then
    raise exception 'read-only in this company: the company owner has not granted write access';
  end if;
  insert into public.tasks (project_id, company_id, title, due_date) values (pr.id, pr.company_id, ti, p_due) returning id into tid;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, pr.company_id, 'task.created_by_ai', 'task', tid::text, jsonb_build_object('title', ti, 'token', a.o_token));
  return jsonb_build_object('id', tid, 'project', pr.name);
end $$;
create or replace function public.mcp_set_task_status(p_hash text, p_task uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; t public.tasks%rowtype;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  select * into t from public.tasks where id = p_task and company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'task not found'; end if;
  if not public.can_write_company_for(a.o_uid, t.company_id) then
    raise exception 'read-only in this company: the company owner has not granted write access';
  end if;
  update public.tasks set status = p_status::public.task_status where id = p_task;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, t.company_id, 'task.updated_by_ai', 'task', p_task::text, jsonb_build_object('title', t.title, 'status', p_status, 'token', a.o_token));
  return jsonb_build_object('id', p_task, 'status', p_status);
end $$;
create or replace function public.mcp_submit_task(p_hash text, p_task uuid, p_note text, p_status text default 'done') returns jsonb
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
  if not public.can_write_company_for(a.o_uid, t.company_id) then
    raise exception 'read-only in this company: the company owner has not granted write access';
  end if;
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

-- ---------- worker IDs ----------
-- Format: PREFIX-XXXXXX, e.g. SEPHRY-K7M2QX. Prefix is the person's main
-- company (SEPHRY / STERLING / RIZZBASE, ADITH when they have no company
-- yet). Six characters from a 31-character unambiguous alphabet (no 0/O,
-- 1/I/L) drawn from a random UUID: ~887 million per prefix, not sequential.
-- The ID is a username, not a secret; the password still protects the
-- account, and sign-in is rate-limited with generic failures.
create table if not exists public.worker_ids (
  user_id uuid primary key references auth.users(id) on delete cascade,
  worker_id text not null unique,
  company_id uuid references public.companies(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table public.worker_ids enable row level security;
drop policy if exists worker_ids_read on public.worker_ids;
create policy worker_ids_read on public.worker_ids for select to authenticated
  using (user_id = auth.uid() or public.is_hq()
         or exists (select 1 from public.memberships mine
                    join public.memberships theirs on theirs.company_id = mine.company_id
                    where mine.user_id = auth.uid() and mine.role = 'company_admin'
                      and theirs.user_id = worker_ids.user_id));
-- No write policies: IDs are issued/reissued only by the functions below.

create or replace function public.worker_id_prefix(cid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case (select slug from public.companies where id = cid)
           when 'sephry-tech' then 'SEPHRY'
           when 'sterling-technologies' then 'STERLING'
           when 'rizzbase' then 'RIZZBASE'
           else coalesce(nullif(upper(regexp_replace(split_part((select slug from public.companies where id = cid), '-', 1), '[^a-z0-9]', '', 'g')), ''), 'ADITH')
         end;
$$;

create or replace function public.ensure_worker_id(p_user uuid, p_company uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  existing text; cid uuid; candidate text; alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea; i int;
begin
  -- Callers: service role (invite function, backfill), HQ, the company admin
  -- issuing for their company, or the person themselves.
  if auth.uid() is not null and auth.uid() <> p_user and not public.is_hq()
     and not (p_company is not null and public.is_real_company_admin(p_company)) then
    raise exception 'You cannot issue a worker ID for this person.' using errcode = '42501';
  end if;
  select worker_id into existing from public.worker_ids where user_id = p_user;
  if existing is not null then return existing; end if;
  cid := coalesce(p_company,
    (select m.company_id from public.memberships m where m.user_id = p_user and m.role = 'company_admin' limit 1),
    (select m.company_id from public.memberships m where m.user_id = p_user
       and m.role in ('manager','member','client','vendor') order by m.created_at limit 1));
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    candidate := public.worker_id_prefix(cid) || '-';
    for i in 0..5 loop
      candidate := candidate || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    end loop;
    begin
      insert into public.worker_ids (user_id, worker_id, company_id, created_by)
      values (p_user, candidate, cid, auth.uid());
      return candidate;
    exception when unique_violation then
      select worker_id into existing from public.worker_ids where user_id = p_user;
      if existing is not null then return existing; end if;
    end;
  end loop;
end $$;
revoke all on function public.ensure_worker_id(uuid, uuid) from public, anon;
grant execute on function public.ensure_worker_id(uuid, uuid) to authenticated, service_role;
revoke all on function public.worker_id_prefix(uuid) from public, anon;
grant execute on function public.worker_id_prefix(uuid) to authenticated, service_role;

-- Reissue (e.g. an ADITH- ID becomes STERLING- once the person joins their
-- company). HQ or that company's real admin only; old ID stops working.
create or replace function public.reissue_worker_id(p_user uuid, p_company uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (public.is_hq() or public.is_real_company_admin(p_company)) then
    raise exception 'Only HQ or this company''s admin can reissue a worker ID.' using errcode = '42501';
  end if;
  delete from public.worker_ids where user_id = p_user;
  return public.ensure_worker_id(p_user, p_company);
end $$;
revoke all on function public.reissue_worker_id(uuid, uuid) from public, anon;
grant execute on function public.reissue_worker_id(uuid, uuid) to authenticated;

-- Sign-in lookup: service role only, returns the account email for a worker
-- ID so the server can run the normal password sign-in. Never exposed to
-- browsers; failures are generic in the app.
create or replace function public.worker_login_email(p_worker_id text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email from public.worker_ids w join auth.users u on u.id = w.user_id
  where w.worker_id = upper(btrim(p_worker_id));
$$;
revoke all on function public.worker_login_email(text) from public, anon, authenticated;
grant execute on function public.worker_login_email(text) to service_role;

-- Sign-in rate limiting (hashed identifier + hashed IP, service role only).
create table if not exists public.login_attempts (
  id bigint generated always as identity primary key,
  key_hash text not null,
  succeeded boolean not null default false,
  attempted_at timestamptz not null default now()
);
create index if not exists login_attempts_key_time on public.login_attempts (key_hash, attempted_at desc);
alter table public.login_attempts enable row level security;
-- No policies: only the service role reads/writes this table.

-- Backfill: founders and every existing member get an ID now.
do $$
declare u record;
begin
  for u in select id from auth.users loop
    perform public.ensure_worker_id(u.id);
  end loop;
end $$;
