-- Batch E (Samuel, 21 Dec 2026): MCP covers the rest of the workspace.
-- New read tools: get_meeting (full record for summarising, incl. general
-- group meetings for HQ owners), list_people, list_departments,
-- list_documents, get_document, list_decisions, list_finance (read only,
-- never money movement), list_notifications, list_presence, get_approval,
-- list_interview_reviews. New write tools: create_invite (authorised here,
-- executed by the invite-user edge function which alone can create the auth
-- account; confirmable in HQ AI operations, seeded ON), add_decision,
-- check_in, check_out, mark_notification_read, record_interview_review
-- (careers scoring/notes; stage changes stay in update_application_status
-- with its existing confirmation rule).
-- Scope rule everywhere: the token's company restriction (mcp_companies)
-- plus the owner's real role. A Sephry-only token sees no Sterling/Rizzbase
-- rows through any new tool; general-group meetings and company-less
-- notifications are visible only when the owner is HQ. Writes obey Batch B:
-- can_write_company_for (staff membership or owner write grant); a
-- read-only co-founder cannot write in another company through MCP either.
-- Additive only: one new table (application_reviews), new functions, tool
-- registry entries. No existing row changes meaning.

-- ---------- helpers ----------
create function public.mcp_is_hq(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.user_id = p_uid and m.company_id is null
      and m.role in ('group_owner','group_admin'));
$$;
revoke all on function public.mcp_is_hq(uuid) from public, anon, authenticated;

create function public.mcp_name(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.full_name),''), split_part(p.email,'@',1), 'Colleague')
  from public.profiles p where p.id = p_uid;
$$;
revoke all on function public.mcp_name(uuid) from public, anon, authenticated;

-- resolve a company slug inside the token scope; null slug = the restricted
-- company, or the only visible one. Raises a plain message otherwise.
create function public.mcp_company_id(p_uid uuid, p_restrict uuid, p_slug text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare cid uuid; n int;
begin
  if p_slug is not null then
    select c.id into cid from public.companies c
     where c.id in (select public.mcp_companies(p_uid, p_restrict, p_slug));
    if cid is null then raise exception 'company not found in this token''s scope'; end if;
    return cid;
  end if;
  if p_restrict is not null then return p_restrict; end if;
  select count(*), min(c.id::text)::uuid into n, cid
    from public.companies c where c.id in (select public.mcp_companies(p_uid, p_restrict));
  if n <> 1 then raise exception 'name the company: this token can see more than one'; end if;
  return cid;
end $$;
revoke all on function public.mcp_company_id(uuid, uuid, text) from public, anon, authenticated;

-- ---------- meetings: list now includes general group, get returns all ----------
create or replace function public.mcp_meetings(p_hash text, p_company text default null, p_upcoming boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'starts_at') from (
    select jsonb_build_object('id', m.id, 'title', m.title, 'starts_at', m.starts_at, 'minutes', m.duration_min,
      'location', m.location, 'agenda', left(m.agenda, 500), 'scope', m.scope,
      'company', coalesce(c.slug, 'adith-general'), 'ended_at', m.ended_at) as x
    from public.meetings m left join public.companies c on c.id = m.company_id
    where ((m.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)))
           or (p_company is null and m.scope = 'general' and public.mcp_is_hq(a.o_uid)))
      and ((p_upcoming and m.starts_at + make_interval(mins => m.duration_min) >= now() and m.ended_at is null)
           or (not p_upcoming and m.starts_at < now()))
    order by case when p_upcoming then m.starts_at end asc, case when not p_upcoming then m.starts_at end desc limit 30) q), '[]'::jsonb);
end $$;

create function public.mcp_meeting(p_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; m public.meetings%rowtype; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select * into m from public.meetings where id = p_id
    and (company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
         or (scope = 'general' and public.mcp_is_hq(a.o_uid)));
  if not found then raise exception 'meeting not found'; end if;
  select jsonb_build_object(
    'id', m.id, 'title', m.title, 'scope', m.scope,
    'company', coalesce((select c.slug from public.companies c where c.id = m.company_id), 'adith-general'),
    'company_name', coalesce((select c.name from public.companies c where c.id = m.company_id), 'ADITH general group'),
    'starts_at', m.starts_at, 'minutes', m.duration_min, 'location', m.location,
    'ended_at', m.ended_at, 'created_by', public.mcp_name(m.created_by),
    'agenda', m.agenda, 'minutes_notes', m.notes,
    'action_items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title,
        'assignee', public.mcp_name(x.assignee_id), 'due_date', x.due_date, 'done', x.done) order by x.created_at)
      from public.meeting_actions x where x.meeting_id = m.id), '[]'::jsonb),
    'decisions', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'body', left(d.body, 4000),
        'by', public.mcp_name(d.created_by), 'created_at', d.created_at) order by d.created_at)
      from public.office_decisions d
      where m.company_id is not null and d.company_id = m.company_id
        and d.body like '%Decided in the meeting: ' || m.title), '[]'::jsonb),
    'attendees', coalesce((select jsonb_agg(jsonb_build_object('name', x.display_name, 'status', x.status,
        'decided_at', x.decided_at) order by x.created_at)
      from public.meeting_admissions x where x.meeting_id = m.id), '[]'::jsonb),
    'guests', coalesce((select jsonb_agg(jsonb_build_object('name', g.display_name, 'joined_at', g.joined_at) order by g.joined_at)
      from public.meeting_guests g where g.meeting_id = m.id), '[]'::jsonb),
    'chat_note', 'Live meeting chat is not stored. The minutes above are the written record; quick notes and general-group decisions are appended into them during the meeting.'
  ) into r;
  return r;
end $$;

-- ---------- people / departments ----------
create function public.mcp_people(p_hash text, p_company text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'company', x->>'name') from (
    select jsonb_build_object('id', m.user_id, 'name', public.mcp_name(m.user_id),
      'company', c.slug, 'company_name', c.name, 'role', m.role,
      'job_title', (select p.job_title from public.profiles p where p.id = m.user_id),
      -- worker IDs only where the owner could see them in the workspace:
      -- themselves, HQ, or a real admin of that company (worker_ids_read)
      'worker_id', case when m.user_id = a.o_uid or public.mcp_is_hq(a.o_uid)
          or exists (select 1 from public.memberships mine where mine.user_id = a.o_uid
                     and mine.company_id = m.company_id and mine.role = 'company_admin')
        then (select w.worker_id from public.worker_ids w where w.user_id = m.user_id) end,
      'departments', coalesce((select jsonb_agg(jsonb_build_object('name', d.name, 'slug', d.slug,
          'is_admin', md.is_admin, 'is_primary', md.is_primary) order by d.name)
        from public.membership_departments md join public.departments d on d.id = md.department_id
        where md.membership_id = m.id), '[]'::jsonb)) as x
    from public.memberships m join public.companies c on c.id = m.company_id
    where m.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
      and m.role in ('company_admin','manager','member')
    limit 200) q), '[]'::jsonb);
end $$;

create function public.mcp_departments(p_hash text, p_company text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'company', x->>'name') from (
    select jsonb_build_object('id', d.id, 'name', d.name, 'slug', d.slug, 'company', c.slug,
      'tagline', d.tagline, 'description', d.description, 'tools', d.tools,
      'members', coalesce((select jsonb_agg(jsonb_build_object('name', public.mcp_name(m.user_id),
          'role', m.role, 'is_admin', md.is_admin, 'is_primary', md.is_primary) order by public.mcp_name(m.user_id))
        from public.membership_departments md join public.memberships m on m.id = md.membership_id
        where md.department_id = d.id), '[]'::jsonb)) as x
    from public.departments d join public.companies c on c.id = d.company_id
    where d.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
    limit 100) q), '[]'::jsonb);
end $$;

-- ---------- documents (metadata only; files stay in the workspace) ----------
create function public.mcp_documents(p_hash text, p_company text default null, p_search text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', d.id, 'title', d.title, 'company', c.slug, 'mime_type', d.mime_type,
      'size_bytes', d.size_bytes, 'uploaded_by', public.mcp_name(d.uploaded_by),
      'client_visible', d.client_visible, 'created_at', d.created_at) as x
    from public.documents d join public.companies c on c.id = d.company_id
    where d.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
      and (p_search is null or d.title ilike '%' || left(p_search, 80) || '%')
    order by d.created_at desc limit 100) q), '[]'::jsonb);
end $$;

create function public.mcp_document(p_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select jsonb_build_object('id', d.id, 'title', d.title, 'company', c.slug, 'company_name', c.name,
      'mime_type', d.mime_type, 'size_bytes', d.size_bytes, 'uploaded_by', public.mcp_name(d.uploaded_by),
      'client_visible', d.client_visible, 'created_at', d.created_at,
      'note', 'Metadata only. Open the file itself in the workspace documents page.')
    into r
  from public.documents d join public.companies c on c.id = d.company_id
  where d.id = p_id and d.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if r is null then raise exception 'document not found'; end if;
  return r;
end $$;

-- ---------- decisions ----------
create function public.mcp_decisions(p_hash text, p_company text default null, p_status text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_status is not null and p_status not in ('active','superseded','archived') then raise exception 'unknown status'; end if;
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', d.id, 'title', d.title, 'body', left(d.body, 4000), 'status', d.status,
      'company', c.slug, 'by', public.mcp_name(d.created_by), 'created_at', d.created_at) as x
    from public.office_decisions d join public.companies c on c.id = d.company_id
    where d.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
      and (p_status is null or d.status = p_status)
    order by d.created_at desc limit 100) q), '[]'::jsonb);
end $$;

create function public.mcp_add_decision(p_hash text, p_company text, p_title text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; did uuid; ti text := btrim(coalesce(p_title,'')); bo text := btrim(coalesce(p_body,''));
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if char_length(ti) not between 3 and 200 then raise exception 'title must be 3 to 200 characters'; end if;
  if char_length(bo) not between 1 and 20000 then raise exception 'body must be 1 to 20000 characters'; end if;
  cid := public.mcp_company_id(a.o_uid, a.o_restrict, p_company);
  if not public.can_write_company_for(a.o_uid, cid) then
    raise exception 'you are read-only in this company, so you cannot record decisions here'; end if;
  insert into public.office_decisions (company_id, title, body, created_by)
  values (cid, ti, bo, a.o_uid) returning id into did;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, cid, 'decision.created_by_ai', 'decision', did::text,
          jsonb_build_object('title', ti, 'token', a.o_token));
  return jsonb_build_object('id', did, 'title', ti, 'company', (select slug from public.companies where id = cid), 'verified',
    exists (select 1 from public.office_decisions where id = did));
end $$;

-- ---------- approvals detail ----------
create function public.mcp_approval(p_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select jsonb_build_object('id', ap.id, 'title', ap.title, 'details', ap.details, 'status', ap.status,
      'company', c.slug, 'requested_by', public.mcp_name(ap.requested_by),
      'decided_by', public.mcp_name(ap.decided_by), 'decided_at', ap.decided_at,
      'decision_note', ap.decision_note, 'created_at', ap.created_at) into r
  from public.approvals ap join public.companies c on c.id = ap.company_id
  where ap.id = p_id and ap.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if r is null then raise exception 'approval not found'; end if;
  return r;
end $$;

-- ---------- finance (read only; same visibility as the finance pages) ----------
create function public.mcp_finance(p_hash text, p_company text default null, p_status text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_status is not null and p_status not in ('pending_finance','pending_department','pending_final','approved','paid','reconciled','rejected','returned','cancelled') then
    raise exception 'unknown status'; end if;
  return jsonb_build_object(
    'note', 'Read only. Money never moves through MCP; approvals and payments happen in the workspace finance pages.',
    'requests', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
      select jsonb_build_object('id', f.id, 'title', f.title, 'details', left(f.details, 1000),
        'company', c.slug, 'department', (select d.name from public.departments d where d.id = f.department_id),
        'requester', public.mcp_name(f.requester_id), 'vendor', f.vendor, 'category', f.category,
        'amount', f.amount, 'needed_by', f.needed_by, 'status', f.status,
        'paid_amount', f.paid_amount, 'paid_at', f.paid_at, 'created_at', f.created_at) as x
      from public.finance_requests f join public.companies c on c.id = f.company_id
      where f.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
        and (p_status is null or f.status = p_status)
        and (f.requester_id = a.o_uid or public.mcp_is_hq(a.o_uid)
             or exists (select 1 from public.finance_members fm where fm.user_id = a.o_uid
                        and (fm.company_id is null or fm.company_id = f.company_id))
             or exists (select 1 from public.memberships m where m.user_id = a.o_uid
                        and m.company_id = f.company_id and m.role = 'company_admin')
             or (f.department_id is not null and exists (select 1 from public.memberships m
                        where m.user_id = a.o_uid and m.company_id = f.company_id
                          and m.role = 'manager' and m.department_id = f.department_id)))
      order by f.created_at desc limit 100) q), '[]'::jsonb),
    'allocations', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
      select jsonb_build_object('id', al.id, 'from_company', fc.slug, 'to_company', tc.slug,
        'amount', al.amount, 'period_label', al.period_label, 'note', al.note,
        'created_by', public.mcp_name(al.created_by), 'created_at', al.created_at) as x
      from public.finance_allocations al
      join public.companies fc on fc.id = al.from_company
      join public.companies tc on tc.id = al.to_company
      where (al.from_company in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
             or al.to_company in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company)))
        and (public.mcp_is_hq(a.o_uid)
             or exists (select 1 from public.finance_members fm where fm.user_id = a.o_uid
                        and (fm.company_id is null or fm.company_id in (al.from_company, al.to_company)))
             or exists (select 1 from public.memberships m where m.user_id = a.o_uid
                        and m.company_id in (al.from_company, al.to_company) and m.role = 'company_admin'))
      order by al.created_at desc limit 100) q), '[]'::jsonb));
end $$;

-- ---------- notifications (own only) ----------
create function public.mcp_notifications(p_hash text, p_unread_only boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'href', n.href,
      'kind', n.kind, 'company', c.slug, 'read_at', n.read_at, 'created_at', n.created_at) as x
    from public.office_notifications n left join public.companies c on c.id = n.company_id
    where n.recipient_id = a.o_uid
      and (n.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
           or (n.company_id is null and public.mcp_is_hq(a.o_uid)))
      and (not coalesce(p_unread_only, false) or n.read_at is null)
    order by n.created_at desc limit 50) q), '[]'::jsonb);
end $$;

create function public.mcp_mark_notification_read(p_hash text, p_id uuid default null, p_all boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; n int;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if p_id is null and not coalesce(p_all, false) then raise exception 'give a notification id, or all=true'; end if;
  update public.office_notifications set read_at = coalesce(read_at, now())
   where recipient_id = a.o_uid and read_at is null
     and (coalesce(p_all, false) or id = p_id)
     and (company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
          or (company_id is null and public.mcp_is_hq(a.o_uid)));
  get diagnostics n = row_count;
  return jsonb_build_object('marked_read', n);
end $$;

-- ---------- presence / check-in / check-out (owner only) ----------
create function public.mcp_presence(p_hash text, p_company text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'company', x->>'name') from (
    select jsonb_build_object('name', public.mcp_name(pr.user_id), 'mine', pr.user_id = a.o_uid,
      'company', c.slug, 'department', (select d.name from public.departments d where d.id = pr.department_id),
      'status', pr.status, 'focus', pr.focus, 'checked_in_at', pr.checked_in_at,
      'planned_from', pr.planned_from, 'planned_until', pr.planned_until,
      'checked_out_at', pr.checked_out_at, 'last_seen_at', pr.last_seen_at) as x
    from public.office_presence pr join public.companies c on c.id = pr.company_id
    where pr.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
    limit 200) q), '[]'::jsonb);
end $$;

create function public.mcp_check_in(p_hash text, p_company text default null, p_department text default null,
  p_focus text default null, p_planned_until timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; did uuid; today date := (now() at time zone 'Africa/Lagos')::date;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  cid := public.mcp_company_id(a.o_uid, a.o_restrict, p_company);
  if not (exists (select 1 from public.memberships m where m.user_id = a.o_uid and m.company_id = cid
                  and m.role in ('company_admin','manager','member'))
          or (public.mcp_is_hq(a.o_uid) and a.o_restrict = cid)) then
    raise exception 'you are not staff of this company, so you cannot check in here'; end if;
  if p_department is not null then
    select d.id into did from public.departments d where d.company_id = cid
      and (d.slug = p_department or lower(d.name) = lower(p_department) or d.slug like lower(p_department) || '-%' or lower(d.name) like lower(p_department) || ' %')
      order by length(d.name) limit 1;
    if did is null then raise exception 'department not found in this company'; end if;
  end if;
  insert into public.office_presence (user_id, company_id, department_id, status, focus,
      checked_in_at, planned_from, planned_until, checked_out_at, last_seen_at, updated_at)
  values (a.o_uid, cid, did, 'online', left(nullif(btrim(coalesce(p_focus,'')),''), 300),
      now(), now(), p_planned_until, null, now(), now())
  on conflict (user_id) do update set company_id = excluded.company_id,
      department_id = coalesce(excluded.department_id, public.office_presence.department_id),
      status = 'online', focus = coalesce(excluded.focus, public.office_presence.focus),
      checked_in_at = now(), planned_from = now(), planned_until = excluded.planned_until,
      checked_out_at = null, last_seen_at = now(), updated_at = now();
  insert into public.daily_reports (user_id, company_id, department_id, report_date, focus,
      checked_in_at, planned_from, planned_until, updated_at)
  values (a.o_uid, cid, did, today, left(nullif(btrim(coalesce(p_focus,'')),''), 1000), now(), now(), p_planned_until, now())
  on conflict (user_id, company_id, report_date) do update set
      department_id = coalesce(excluded.department_id, public.daily_reports.department_id),
      focus = coalesce(excluded.focus, public.daily_reports.focus),
      checked_in_at = coalesce(public.daily_reports.checked_in_at, excluded.checked_in_at),
      planned_from = excluded.planned_from, planned_until = excluded.planned_until, updated_at = now();
  return jsonb_build_object('checked_in', true, 'company', (select slug from public.companies where id = cid),
    'department', (select name from public.departments where id = did), 'at', now());
end $$;

create function public.mcp_check_out(p_hash text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; today date := (now() at time zone 'Africa/Lagos')::date;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  select company_id into cid from public.office_presence where user_id = a.o_uid;
  if cid is not null and cid not in (select public.mcp_companies(a.o_uid, a.o_restrict)) then
    raise exception 'your current check-in is outside this token''s scope'; end if;
  update public.office_presence set status = 'offline', focus = null, checked_in_at = null,
      checked_out_at = now(), last_seen_at = now(), updated_at = now()
   where user_id = a.o_uid;
  if cid is not null then
    insert into public.daily_reports (user_id, company_id, report_date, accomplished, checked_out_at, updated_at)
    values (a.o_uid, cid, today, left(nullif(btrim(coalesce(p_note,'')),''), 8000), now(), now())
    on conflict (user_id, company_id, report_date) do update set
        accomplished = coalesce(excluded.accomplished, public.daily_reports.accomplished),
        checked_out_at = now(), updated_at = now();
  end if;
  return jsonb_build_object('checked_out', true, 'at', now());
end $$;

-- ---------- careers: interview reviews (scores + notes on an application) ----------
create table public.application_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  score int check (score between 0 and 100),
  rubric jsonb not null default '{}'::jsonb check (pg_column_size(rubric) <= 10000),
  notes text check (char_length(notes) <= 8000),
  created_at timestamptz not null default now(),
  check (score is not null or char_length(btrim(coalesce(notes,''))) > 0)
);
create index application_reviews_app on public.application_reviews (application_id, created_at desc);
alter table public.application_reviews enable row level security;
create policy application_reviews_read on public.application_reviews for select to authenticated
  using (public.is_hq() or public.hr_is_officer(company_id));
-- no write policies: reviews are recorded through the MCP function below
-- (and stay attributable to the token owner).

create function public.mcp_record_interview_review(p_hash text, p_reference text, p_score int default null,
  p_notes text default null, p_rubric jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; r record; rid uuid;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'record_interview_review');
  if a.o_scope <> 'read_write' then raise exception 'This token is read-only.'; end if;
  if p_score is not null and p_score not between 0 and 100 then raise exception 'Score must be a whole number from 0 to 100.'; end if;
  if p_score is null and char_length(btrim(coalesce(p_notes,''))) = 0 then
    raise exception 'Give a score, interview notes, or both.'; end if;
  if p_rubric is null or jsonb_typeof(p_rubric) <> 'object' or pg_column_size(p_rubric) > 10000 then
    raise exception 'Rubric must be an object under 10 KB, for example {"communication": 8}.'; end if;
  select ap.id, ap.reference, j.company_id as cid into r
  from public.job_applications ap join public.job_openings j on j.id = ap.job_id
  where ap.reference = upper(btrim(p_reference)) and public.ai_is_hr(a.o_uid, j.company_id)
    and j.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'Application not found.'; end if;
  insert into public.application_reviews (application_id, company_id, reviewer_id, score, rubric, notes)
  values (r.id, r.cid, a.o_uid, p_score, p_rubric, left(nullif(btrim(coalesce(p_notes,'')),''), 8000))
  returning id into rid;
  perform public.ai_log(a.o_uid, a.o_token, 'record_interview_review', 'ok', 'job_application', r.id::text, r.cid);
  return jsonb_build_object('recorded', true, 'review_id', rid, 'reference', r.reference,
    'score', p_score, 'verified', exists (select 1 from public.application_reviews where id = rid));
end $$;

create function public.mcp_list_interview_reviews(p_hash text, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; r record;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'list_interview_reviews');
  select ap.id, ap.reference, ap.stage, j.company_id as cid into r
  from public.job_applications ap join public.job_openings j on j.id = ap.job_id
  where ap.reference = upper(btrim(p_reference)) and public.ai_is_hr(a.o_uid, j.company_id)
    and j.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'Application not found.'; end if;
  return jsonb_build_object('reference', r.reference, 'status', r.stage,
    'average_score', (select round(avg(score), 1) from public.application_reviews
                      where application_id = r.id and score is not null),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'score', x.score,
        'rubric', x.rubric, 'notes', x.notes, 'by', public.mcp_name(x.reviewer_id),
        'created_at', x.created_at) order by x.created_at desc)
      from public.application_reviews x where x.application_id = r.id), '[]'::jsonb));
end $$;

-- ---------- invite authorisation (edge function executes the invite) ----------
-- The invite-user edge function holds the service key that creates the auth
-- account. When the caller is an MCP token instead of a signed-in person,
-- it asks here first: token valid + read_write, tool switched on, autonomy
-- and role allow it, company inside the token scope, and the same Batch B
-- invite rules as the signed-in path. Returns the token owner.
create function public.mcp_invite_authorize(p_hash text, p_company uuid, p_role text,
  p_hq_access boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a record; real_admin boolean; can_write boolean; group_owner boolean; admin_count int;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'create_invite');
  if a.o_scope <> 'read_write' then raise exception 'This token is read-only.'; end if;
  if p_role not in ('company_admin','manager','member','client','vendor') then
    raise exception 'Role must be company_admin, manager, member, client or vendor.'; end if;
  if p_company not in (select public.mcp_companies(a.o_uid, a.o_restrict)) then
    raise exception 'That company is outside this token''s scope.'; end if;
  real_admin := exists (select 1 from public.memberships m where m.user_id = a.o_uid
                        and m.company_id = p_company and m.role = 'company_admin');
  can_write := public.can_write_company_for(a.o_uid, p_company);
  group_owner := exists (select 1 from public.memberships m where m.user_id = a.o_uid
                         and m.company_id is null and m.role = 'group_owner');
  select count(*) into admin_count from public.memberships
   where company_id = p_company and role = 'company_admin';
  if not real_admin and not can_write and not (group_owner and admin_count = 0)
     and not (coalesce(p_hq_access,false) and group_owner) then
    raise exception 'You are read-only in this company, so you cannot invite people here. Ask the company owner to grant write access or invite them.'; end if;
  if p_role = 'company_admin' and not real_admin and not (group_owner and admin_count = 0)
     and not (coalesce(p_hq_access,false) and group_owner) then
    raise exception 'Only this company''s own admin can invite a company admin. Invite them as manager or member.'; end if;
  if coalesce(p_hq_access,false) and not group_owner then
    raise exception 'Only the group owner can grant HQ access.'; end if;
  return a.o_uid;
end $$;
revoke all on function public.mcp_invite_authorize(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.mcp_invite_authorize(text, uuid, text, boolean) to service_role;

create function public.mcp_invite_audit(p_hash text, p_target uuid, p_company uuid, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, p_company, 'user.invited_by_ai', 'user', p_target::text,
          coalesce(p_meta, '{}'::jsonb) || jsonb_build_object('token', a.o_token));
  perform public.ai_log(a.o_uid, a.o_token, 'create_invite', 'ok', 'user', p_target::text, p_company);
end $$;
revoke all on function public.mcp_invite_audit(text, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_invite_audit(text, uuid, uuid, jsonb) to service_role;

-- ---------- tool registry + confirmable list + hourly cap ----------
update public.ai_settings set value = value || '{
  "get_meeting":            {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_people":            {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_departments":       {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_documents":         {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "get_document":           {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_decisions":         {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_finance":           {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_notifications":     {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_presence":          {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "get_approval":           {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_interview_reviews": {"enabled":true,"kind":"read",   "roles":["hr","hq"]},
  "create_invite":          {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "add_decision":           {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "check_in":               {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "check_out":              {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "mark_notification_read": {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "record_interview_review":{"enabled":true,"kind":"execute","roles":["hr","hq"]}
}'::jsonb where key = 'tools';

-- Invites create accounts: a person confirms first, like a task submission
-- can be set to. HQ can switch this off in AI operations.
update public.ai_settings
   set value = jsonb_set(value, '{confirm_tools}',
       case when value -> 'confirm_tools' @> '["create_invite"]'::jsonb
            then value -> 'confirm_tools'
            else (value -> 'confirm_tools') || '["create_invite"]'::jsonb end)
 where key = 'escalation';

-- every write tool is confirmable in HQ and counts toward the hourly cap
-- (submit_task was missing from both lists; fixed here)
create or replace function public.ai_set_setting(p_key text, p_value jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare t text; n numeric;
begin
  if not public.is_hq() then raise exception 'Only HQ can change the AI settings.'; end if;
  if p_key = 'autonomy_level' and (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not in (1,2,3,4)) then raise exception 'Autonomy level must be 1, 2, 3 or 4.'; end if;
  if p_key = 'style' then
    if jsonb_typeof(p_value) <> 'object' or p_value ->> 'tone' not in ('professional','friendly','direct') or p_value ->> 'length' not in ('brief','normal','detailed')
       or jsonb_typeof(p_value -> 'note') <> 'string' or char_length(p_value ->> 'note') > 300 then raise exception 'Choose a tone and a length; the note is up to 300 characters.'; end if;
  elsif p_key = 'escalation' then
    if jsonb_typeof(p_value) <> 'object' or jsonb_typeof(p_value -> 'confirm_tools') <> 'array' or jsonb_typeof(p_value -> 'max_changes_per_hour') <> 'number' then raise exception 'Invalid escalation rules.'; end if;
    n := (p_value ->> 'max_changes_per_hour')::numeric;
    if n <> trunc(n) or n < 5 or n > 500 then raise exception 'The hourly limit is a whole number from 5 to 500.'; end if;
    for t in select jsonb_array_elements_text(p_value -> 'confirm_tools') loop
      if t not in ('add_task','set_task_status','submit_task','submit_application','update_application_status',
                   'update_recruitment_config','create_invite','add_decision','check_in','check_out',
                   'mark_notification_read','record_interview_review') then raise exception 'Unknown tool.'; end if;
    end loop;
  elsif p_key = 'alerts' then
    if jsonb_typeof(p_value) <> 'object' or jsonb_typeof(p_value -> 'refused') <> 'boolean' or jsonb_typeof(p_value -> 'limit_hit') <> 'boolean' or jsonb_typeof(p_value -> 'errors') <> 'boolean' then raise exception 'Invalid alert settings.'; end if;
  end if;
  insert into public.ai_settings (key, value, updated_by, updated_at) values (p_key, p_value, auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = auth.uid(), updated_at = now();
  perform public.log_event('ai.setting.changed', 'ai_setting', p_key, null, '{}');
end $$;

create or replace function public.mcp_policy(p_hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; esc jsonb; st jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select value into st from public.ai_settings where key = 'style';
  select value into esc from public.ai_settings where key = 'escalation';
  return jsonb_build_object('style', coalesce(st, '{"tone":"professional","length":"normal","note":""}'::jsonb),
    'confirm_tools', coalesce(esc -> 'confirm_tools', '[]'::jsonb),
    'max_changes_per_hour', coalesce((esc ->> 'max_changes_per_hour')::int, 60),
    'changes_last_hour', (select count(*) from public.ai_audit_log l where l.actor_id = a.o_uid and l.result = 'ok' and l.created_at > now() - interval '1 hour'
      and l.tool in ('add_task','set_task_status','submit_task','submit_application','update_application_status',
                     'update_recruitment_config','create_invite','add_decision','check_in','check_out',
                     'mark_notification_read','record_interview_review')));
end $$;

revoke all on function public.mcp_meeting, public.mcp_people, public.mcp_departments, public.mcp_documents,
  public.mcp_document, public.mcp_decisions, public.mcp_add_decision, public.mcp_approval, public.mcp_finance,
  public.mcp_notifications, public.mcp_mark_notification_read, public.mcp_presence, public.mcp_check_in,
  public.mcp_check_out, public.mcp_record_interview_review, public.mcp_list_interview_reviews from public;
grant execute on function public.mcp_meeting, public.mcp_people, public.mcp_departments, public.mcp_documents,
  public.mcp_document, public.mcp_decisions, public.mcp_add_decision, public.mcp_approval, public.mcp_finance,
  public.mcp_notifications, public.mcp_mark_notification_read, public.mcp_presence, public.mcp_check_in,
  public.mcp_check_out, public.mcp_record_interview_review, public.mcp_list_interview_reviews
  to anon, authenticated, service_role;

-- resolve slug/department names for an invite, inside the token scope only
create function public.mcp_invite_target(p_hash text, p_company text default null, p_department text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; cid uuid; did uuid;
begin
  select * into a from public.mcp_auth(p_hash);
  cid := public.mcp_company_id(a.o_uid, a.o_restrict, p_company);
  if p_department is not null then
    select d.id into did from public.departments d where d.company_id = cid
      and (d.slug = p_department or lower(d.name) = lower(p_department) or d.id::text = p_department or d.slug like lower(p_department) || '-%' or lower(d.name) like lower(p_department) || ' %')
      order by length(d.name) limit 1;
    if did is null then raise exception 'department not found in this company'; end if;
  end if;
  return jsonb_build_object('company_id', cid,
    'company', (select slug from public.companies where id = cid), 'department_id', did);
end $$;
revoke all on function public.mcp_invite_target(text, text, text) from public;
grant execute on function public.mcp_invite_target(text, text, text) to anon, authenticated, service_role;
