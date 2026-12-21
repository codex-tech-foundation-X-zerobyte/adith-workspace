-- Task comments broken for HQ (Samuel, 21 Dec 2026: "cant drop a comment
-- on a task"). Cause: commentTask inserts company_id as the zero-UUID
-- placeholder (the column is NOT NULL; task_comments_company fills the
-- real company from the task). guard_founder_readonly runs BEFORE that
-- trigger (name order) and 0056 only resolved the parent company when
-- company_id was NULL — the zero placeholder was taken literally, and
-- founder_readonly(zero) is true for every HQ user (no membership in the
-- zero company), so Samuel was refused as "read-only" even in Sephry,
-- his own company. Same placeholder is used by department_records.
-- Fix: the zero UUID means "not set yet" — resolve the company from the
-- parent row (now including department_id), exactly like NULL.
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
    if tg_op = 'INSERT' then return new; end if;
    if tg_op = 'DELETE' and not public.is_group_owner() then
      raise exception 'Only the group owner can delete a company.' using errcode = '42501';
    end if;
    cid := (rowj ->> 'id')::uuid;
  elsif mode = 'membership' then
    cid := (rowj ->> 'company_id')::uuid;
    if cid is null then return coalesce(new, old); end if;
    if public.is_real_company_admin(cid) then return coalesce(new, old); end if;
    if public.is_group_owner() and not exists (
         select 1 from public.memberships m
         where m.company_id = cid and m.role = 'company_admin') then
      return coalesce(new, old);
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
    if cid is null or cid = '00000000-0000-0000-0000-000000000000'::uuid then
      -- company_id is filled by a later trigger from the parent row;
      -- NULL and the zero-UUID placeholder both mean "not set yet"
      cid := null;
      if rowj ? 'channel_id' and (rowj ->> 'channel_id') is not null then
        select company_id into cid from public.channels where id = (rowj ->> 'channel_id')::uuid;
      elsif rowj ? 'project_id' and (rowj ->> 'project_id') is not null then
        select company_id into cid from public.projects where id = (rowj ->> 'project_id')::uuid;
      elsif rowj ? 'meeting_id' and (rowj ->> 'meeting_id') is not null then
        select company_id into cid from public.meetings where id = (rowj ->> 'meeting_id')::uuid;
      elsif rowj ? 'task_id' and (rowj ->> 'task_id') is not null then
        select company_id into cid from public.tasks where id = (rowj ->> 'task_id')::uuid;
      elsif rowj ? 'department_id' and (rowj ->> 'department_id') is not null then
        select company_id into cid from public.departments where id = (rowj ->> 'department_id')::uuid;
      elsif rowj ? 'request_id' and (rowj ->> 'request_id') is not null then
        select company_id into cid from public.client_requests where id = (rowj ->> 'request_id')::uuid;
      end if;
    end if;
  end if;
  if cid is not null and public.founder_readonly(cid) then
    raise exception 'Read-only here: co-founders can view this company but not change anything. Ask the company owner to grant write access or invite you as staff.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
