-- Notifications handle everything (Samuel, 21 Dec 2026, post-meeting list item 12):
-- "If someone checks in, everybody should receive a notification... If someone
-- uploaded a project, everybody should receive a notification" — in app and
-- out of app (push). 0049 covered task assigned/done/commented, meeting
-- scheduled, approval requested/decided and decisions. This extends the same
-- one path (notify_user -> office_notifications -> dispatch_push -> Web Push)
-- to every significant event, with a sensible audience per event:
--   * company events  -> that company's staff + HQ founders (company_staff).
--     Co-founders who are read-only in another company still receive them
--     (view notifications); workers never receive another company's events.
--   * general/HQ events -> every ADITH staff member (never clients/vendors).
--   * direct things (assignment, placement, decision on your request)
--     -> the person, plus whoever must act next.
--   * sensitive things (finance, leave) -> approvers + HQ, not all workers.
-- The actor is never notified about their own action (except the test
-- notification, which is the point), per-kind in-app preferences are
-- respected, and an identical notification inside 60 seconds is dropped so
-- double writes cannot storm anybody. Additive only; every trigger is
-- wrapped so a notification can never fail the work that caused it.

-- A reliable order for notifications created in the same instant (dedupe
-- below needs "what arrived after what", timestamps alone cannot say).
alter table public.office_notifications
  add column if not exists seq bigint generated always as identity;
create index if not exists office_notifications_recipient_seq
  on public.office_notifications (recipient_id, seq desc);

-- ---------- shared helpers ----------
create or replace function public.person_name(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1), 'A colleague')
  from public.profiles pr where pr.id = p_uid;
$$;
revoke all on function public.person_name(uuid) from public, anon, authenticated;

create or replace function public.company_name(p_company uuid) returns text
language sql stable security definer set search_path = '' as $$
  select name from public.companies where id = p_company;
$$;
revoke all on function public.company_name(uuid) from public, anon, authenticated;

-- The href a recipient should land on: HQ people in HQ, company staff in
-- their company. p_suffix is the shared tail ('/projects', '/tasks', ...);
-- p_hq_suffix overrides it where the HQ route differs ('/departments').
create or replace function public.notify_href(p_recipient uuid, p_company uuid, p_suffix text, p_hq_suffix text default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare slug text;
begin
  if exists (select 1 from public.memberships m where m.user_id = p_recipient and m.company_id is null) then
    return '/hq' || coalesce(p_hq_suffix, p_suffix);
  end if;
  slug := public.company_slug(coalesce(p_company,
    (select m.company_id from public.memberships m
     where m.user_id = p_recipient and m.company_id is not null
       and m.role in ('company_admin','manager','member')
     order by m.created_at limit 1)));
  if slug is null then return '/account'; end if;
  return '/c/' || slug || p_suffix;
end $$;
revoke all on function public.notify_href(uuid, uuid, text, text) from public, anon, authenticated;

-- One path, now with storm protection: an identical unread-or-read
-- notification to the same person inside 60 seconds is a duplicate write,
-- not news. Self-notification stays suppressed; preferences stay respected.
create or replace function public.notify_user(p_recipient uuid, p_company uuid, p_kind text, p_title text, p_body text, p_href text, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = p_actor then return; end if;
  if p_kind <> 'general' and exists (
    select 1 from public.notification_preferences np
    where np.user_id = p_recipient and (np.events -> p_kind ->> 'in_app') = 'false') then return; end if;
  -- identical inside 60s is a duplicate write, unless something different
  -- arrived in between (check out, then back in, is real news again)
  if exists (
    select 1 from public.office_notifications n
    where n.recipient_id = p_recipient and n.kind = p_kind
      and n.title = left(p_title, 200)
      and coalesce(n.href, '') = coalesce(left(p_href, 500), '')
      and n.created_at > now() - interval '60 seconds'
      and not exists (
        select 1 from public.office_notifications m
        where m.recipient_id = p_recipient and m.seq > n.seq
          and m.title <> n.title)) then return; end if;
  insert into public.office_notifications (recipient_id, company_id, kind, title, body, href, actor_id)
  values (p_recipient, p_company, p_kind, left(p_title, 200), left(p_body, 1000), left(p_href, 500), p_actor);
exception when others then return;  -- a notification must never fail the work that caused it
end $$;
revoke all on function public.notify_user(uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;

-- Everybody who should know about a company event: that company's staff
-- plus HQ (founders included, read-only or not). Never other workers,
-- never clients/vendors.
create or replace function public.notify_company(p_company uuid, p_kind text, p_title text, p_body text,
  p_suffix text, p_actor uuid, p_exclude uuid default null, p_hq_suffix text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  for r in select public.company_staff(p_company) loop
    if r is distinct from p_exclude then
      perform public.notify_user(r, p_company, p_kind, p_title, p_body,
        public.notify_href(r, p_company, p_suffix, p_hq_suffix), p_actor);
    end if;
  end loop;
exception when others then return;
end $$;
revoke all on function public.notify_company(uuid, text, text, text, text, uuid, uuid, text) from public, anon, authenticated;

-- Everybody on ADITH staff (general/HQ events). Clients/vendors excluded.
create or replace function public.notify_all_staff(p_kind text, p_title text, p_body text,
  p_suffix text, p_actor uuid, p_hq_suffix text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  for r in select distinct m.user_id from public.memberships m
           where m.role in ('group_owner','group_admin','company_admin','manager','member') loop
    perform public.notify_user(r, null, p_kind, p_title, p_body,
      public.notify_href(r, null, p_suffix, p_hq_suffix), p_actor);
  end loop;
exception when others then return;
end $$;
revoke all on function public.notify_all_staff(text, text, text, text, uuid, text) from public, anon, authenticated;

-- People who approve things in a company, plus HQ (finance, leave, approvals).
create or replace function public.notify_approvers(p_company uuid, p_kind text, p_title text, p_body text,
  p_suffix text, p_actor uuid, p_hq_suffix text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  for r in select distinct m.user_id from public.memberships m
           where (m.company_id = p_company and m.role in ('company_admin','manager'))
              or (m.company_id is null and m.role in ('group_owner','group_admin')) loop
    perform public.notify_user(r, p_company, p_kind, p_title, p_body,
      public.notify_href(r, p_company, p_suffix, p_hq_suffix), p_actor);
  end loop;
exception when others then return;
end $$;
revoke all on function public.notify_approvers(uuid, text, text, text, text, uuid, text) from public, anon, authenticated;

-- ---------- test notification (Samuel verifies delivery himself) ----------
-- Always lands in-app for the caller and attempts push to their devices,
-- whatever their per-kind preferences say; the reply says plainly whether
-- any device is registered so the screen can prompt Enable / install.
create or replace function public.send_test_notification()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare nid uuid; devices int; push_on boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if exists (select 1 from public.office_notifications
             where recipient_id = auth.uid() and kind = 'test'
               and created_at > now() - interval '10 seconds') then
    return jsonb_build_object('ok', true, 'throttled', true,
      'devices', (select count(*) from public.push_subscriptions where user_id = auth.uid()));
  end if;
  insert into public.office_notifications (recipient_id, company_id, kind, title, body, href, actor_id)
  values (auth.uid(), null, 'test', 'Test notification',
          'This is the ADITH test notification. If you can read this, in-app notifications work on your account.',
          '/account', auth.uid())
  returning id into nid;
  select count(*) into devices from public.push_subscriptions where user_id = auth.uid();
  select coalesce((select push from public.notification_preferences where user_id = auth.uid()), true) into push_on;
  return jsonb_build_object('ok', true, 'id', nid, 'devices', devices, 'push_enabled', push_on);
end $$;
revoke all on function public.send_test_notification() from public, anon;
grant execute on function public.send_test_notification() to authenticated;

-- ---------- presence: checked in / checked out ----------
-- Fires on the real transition only: offline (or a new Lagos day) -> in,
-- in -> offline. Status flips online/busy/break and repeat check-ins the
-- same day without checking out stay quiet.
create or replace function public.notify_presence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text := public.person_name(new.user_id);
        dept text; body text; checked_in boolean; checked_out boolean;
begin
  checked_in := new.status <> 'offline' and new.checked_in_at is not null and (
    tg_op = 'INSERT' or old.status = 'offline' or old.checked_in_at is null
    or old.checked_out_at is not null
    or (old.checked_in_at at time zone 'Africa/Lagos')::date
       < (new.checked_in_at at time zone 'Africa/Lagos')::date);
  checked_out := tg_op = 'UPDATE' and new.status = 'offline'
    and old.status <> 'offline' and old.checked_in_at is not null;
  if not (checked_in or checked_out) then return new; end if;
  select d.name into dept from public.departments d where d.id = new.department_id;
  if checked_in then
    body := coalesce(dept || ' department · ', '')
         || coalesce(public.company_name(new.company_id), 'ADITH')
         || case when new.planned_until is not null
              then ' · staying until ' || to_char(new.planned_until at time zone 'Africa/Lagos', 'HH12:MI AM')
              else '' end;
    if new.company_id is not null then
      perform public.notify_company(new.company_id, 'presence', who || ' checked in today', body,
        '/department', new.user_id, null, '/office');
    else
      perform public.notify_all_staff('presence', who || ' checked in today', body, '/office', new.user_id);
    end if;
  else
    body := coalesce(dept || ' department · ', '') || coalesce(public.company_name(new.company_id), 'ADITH');
    if new.company_id is not null then
      perform public.notify_company(new.company_id, 'presence', who || ' checked out', body,
        '/department', new.user_id, null, '/office');
    else
      perform public.notify_all_staff('presence', who || ' checked out', body, '/office', new.user_id);
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_presence() from public, anon, authenticated;
drop trigger if exists presence_notify on public.office_presence;
create trigger presence_notify after insert or update on public.office_presence
  for each row execute function public.notify_presence();

-- ---------- projects: created/uploaded, finished ----------
create or replace function public.notify_project() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := coalesce(new.owner_id, auth.uid());
begin
  if tg_op = 'INSERT' then
    perform public.notify_company(new.company_id, 'projects',
      public.person_name(actor) || ' added a project',
      new.name || ' · ' || coalesce(public.company_name(new.company_id), ''),
      '/projects', actor);
  elsif new.status = 'done' and old.status <> 'done' then
    perform public.notify_company(new.company_id, 'projects', 'Project finished',
      new.name || ' · ' || coalesce(public.company_name(new.company_id), ''),
      '/projects', auth.uid());
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_project() from public, anon, authenticated;
drop trigger if exists projects_notify on public.projects;
create trigger projects_notify after insert or update of status on public.projects
  for each row execute function public.notify_project();

-- ---------- tasks: created broadcast; done broadcast ----------
-- Assigned/commented keep their 0049 direct notifications. Creation tells
-- the company (the assignee is excluded — they get "assigned to you");
-- done tells the company instead of only creator/assignee.
create or replace function public.notify_task_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := coalesce(new.created_by, auth.uid());
begin
  perform public.notify_company(new.company_id, 'tasks',
    public.person_name(actor) || ' created a task', new.title, '/tasks', actor, new.assignee_id);
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_task_created() from public, anon, authenticated;
drop trigger if exists tasks_notify_created on public.tasks;
create trigger tasks_notify_created after insert on public.tasks
  for each row execute function public.notify_task_created();

create or replace function public.notify_task_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and old.status <> 'done' then
    perform public.notify_company(new.company_id, 'tasks', 'Task done', new.title, '/tasks', auth.uid());
    -- a creator who is not company staff (should not happen) still hears
    if new.created_by is not null and not exists (
        select 1 from public.company_staff(new.company_id) s where s = new.created_by) then
      perform public.notify_user(new.created_by, new.company_id, 'tasks', 'Task done', new.title, '/hq/tasks', auth.uid());
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_task_done() from public, anon, authenticated;

-- meeting action items assigned to someone
create or replace function public.notify_meeting_action() returns trigger
language plpgsql security definer set search_path = '' as $$
declare mt text;
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or old.assignee_id is distinct from new.assignee_id) then
    select title into mt from public.meetings where id = new.meeting_id;
    perform public.notify_user(new.assignee_id, new.company_id, 'tasks',
      'Action item assigned to you', new.title || coalesce(' · ' || mt, ''),
      public.notify_href(new.assignee_id, new.company_id, '/meetings'), auth.uid());
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_meeting_action() from public, anon, authenticated;
drop trigger if exists meeting_actions_notify on public.meeting_actions;
create trigger meeting_actions_notify after insert or update of assignee_id on public.meeting_actions
  for each row execute function public.notify_meeting_action();

-- ---------- documents uploaded ----------
create or replace function public.notify_document() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_company(new.company_id, 'documents',
    public.person_name(new.uploaded_by) || ' uploaded a document',
    new.title || ' · ' || coalesce(public.company_name(new.company_id), ''),
    '/documents', new.uploaded_by);
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_document() from public, anon, authenticated;
drop trigger if exists documents_notify on public.documents;
create trigger documents_notify after insert on public.documents
  for each row execute function public.notify_document();

-- ---------- meetings: ended (scheduled already covered, incl. general) ----------
create or replace function public.notify_meeting_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ended_at is not null and old.ended_at is null then
    if new.scope = 'general' then
      perform public.notify_all_staff('meetings', 'General group meeting ended', new.title, '/meetings', auth.uid());
    else
      perform public.notify_company(new.company_id, 'meetings', 'Meeting ended', new.title, '/meetings', auth.uid());
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_meeting_ended() from public, anon, authenticated;
drop trigger if exists meetings_notify_ended on public.meetings;
create trigger meetings_notify_ended after update of ended_at on public.meetings
  for each row execute function public.notify_meeting_ended();

-- ---------- people: joined, role changed, removed, department placement ----------
create or replace function public.notify_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text; where_ text; actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    who := public.person_name(new.user_id);
    if new.company_id is null then
      perform public.notify_all_staff('people', who || ' joined ADITH HQ',
        'New group ' || replace(new.role::text, '_', ' '), '/people', new.user_id, '/people');
      perform public.notify_user(new.user_id, null, 'people', 'Welcome to ADITH HQ',
        'You now have group-level access.', '/account', null);
    elsif new.role in ('client','vendor') then
      perform public.notify_approvers(new.company_id, 'people', who || ' joined as a ' || new.role::text,
        coalesce(public.company_name(new.company_id), ''), '/people', new.user_id);
      perform public.notify_user(new.user_id, new.company_id, 'people',
        'Welcome to ' || coalesce(public.company_name(new.company_id), 'ADITH'),
        'Your access is ready.', '/account', null);
    else
      perform public.notify_company(new.company_id, 'people', who || ' joined '
        || coalesce(public.company_name(new.company_id), 'the company'),
        'New ' || replace(new.role::text, '_', ' '), '/people', new.user_id);
      perform public.notify_user(new.user_id, new.company_id, 'people',
        'Welcome to ' || coalesce(public.company_name(new.company_id), 'ADITH'),
        'Your access is ready.', '/account', null);
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      where_ := coalesce(public.company_name(new.company_id), 'ADITH HQ');
      perform public.notify_user(new.user_id, new.company_id, 'people', 'Your role changed',
        'You are now ' || replace(new.role::text, '_', ' ') || ' in ' || where_ || '.', '/account', actor);
      if new.company_id is not null then
        perform public.notify_approvers(new.company_id, 'people',
          public.person_name(new.user_id) || ' is now ' || replace(new.role::text, '_', ' '),
          where_, '/people', actor, '/access');
      end if;
    end if;
    return new;
  else  -- DELETE
    where_ := coalesce(public.company_name(old.company_id), 'ADITH HQ');
    perform public.notify_user(old.user_id, null, 'people', 'Access removed',
      'Your access to ' || where_ || ' was removed.', '/account', actor);
    if old.company_id is not null and old.role not in ('client','vendor') then
      perform public.notify_company(old.company_id, 'people',
        public.person_name(old.user_id) || ' left ' || where_, '', '/people', actor, old.user_id);
    end if;
    return old;
  end if;
exception when others then return coalesce(new, old);
end $$;
revoke all on function public.notify_membership() from public, anon, authenticated;
drop trigger if exists memberships_notify on public.memberships;
create trigger memberships_notify after insert or update of role or delete on public.memberships
  for each row execute function public.notify_membership();

create or replace function public.notify_department_placement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid; cid uuid; dept text; actor uuid := auth.uid(); r uuid;
begin
  select m.user_id, m.company_id into uid, cid from public.memberships m where m.id = new.membership_id;
  select d.name into dept from public.departments d where d.id = new.department_id;
  if uid is null or dept is null then return new; end if;
  if tg_op = 'INSERT' then
    perform public.notify_user(uid, cid, 'people', 'You were placed in ' || dept,
      coalesce(public.company_name(cid), '') || case when new.is_admin then ' · department admin' else '' end,
      '/account', actor);
    -- the department hears about its new member; HQ hears through company_staff below
    for r in select distinct m.user_id from public.membership_departments md
             join public.memberships m on m.id = md.membership_id
             where md.department_id = new.department_id loop
      perform public.notify_user(r, cid, 'people',
        public.person_name(uid) || ' joined ' || dept,
        coalesce(public.company_name(cid), ''),
        public.notify_href(r, cid, '/department', '/departments'), actor);
    end loop;
    perform public.notify_approvers(cid, 'people',
      public.person_name(uid) || ' joined ' || dept,
      coalesce(public.company_name(cid), ''), '/departments', actor, '/departments');
  elsif new.is_admin is distinct from old.is_admin then
    perform public.notify_user(uid, cid, 'people',
      case when new.is_admin then 'You are now department admin for ' || dept
           else 'Department admin removed for ' || dept end,
      coalesce(public.company_name(cid), ''), '/account', actor);
    perform public.notify_approvers(cid, 'people',
      public.person_name(uid) || case when new.is_admin then ' is now department admin for '
                                       else ' is no longer department admin for ' end || dept,
      coalesce(public.company_name(cid), ''), '/departments', actor, '/departments');
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_department_placement() from public, anon, authenticated;
drop trigger if exists membership_departments_notify on public.membership_departments;
create trigger membership_departments_notify after insert or update of is_admin on public.membership_departments
  for each row execute function public.notify_department_placement();

create or replace function public.notify_department_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_company(new.company_id, 'people', 'New department: ' || new.name,
    coalesce(public.company_name(new.company_id), ''), '/departments', auth.uid());
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_department_created() from public, anon, authenticated;
drop trigger if exists departments_notify on public.departments;
create trigger departments_notify after insert on public.departments
  for each row execute function public.notify_department_created();

-- ---------- finance: requests and allocations (approvers + HQ, not all workers) ----------
create or replace function public.notify_finance_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text := public.person_name(new.requester_id);
begin
  if tg_op = 'INSERT' then
    perform public.notify_approvers(new.company_id, 'finance', 'Finance request from ' || who,
      new.title || ' · ' || coalesce(public.company_name(new.company_id), ''), '/finance', new.requester_id);
  elsif new.status is distinct from old.status then
    perform public.notify_user(new.requester_id, new.company_id, 'finance',
      'Finance request ' || replace(new.status, '_', ' '), new.title,
      public.notify_href(new.requester_id, new.company_id, '/finance'), auth.uid());
    perform public.notify_approvers(new.company_id, 'finance',
      'Finance request ' || replace(new.status, '_', ' '),
      new.title || ' · ' || who, '/finance', auth.uid());
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_finance_request() from public, anon, authenticated;
drop trigger if exists finance_requests_notify on public.finance_requests;
create trigger finance_requests_notify after insert or update of status on public.finance_requests
  for each row execute function public.notify_finance_request();

create or replace function public.notify_finance_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare title text := 'Allocation recorded';
        body text := coalesce(public.company_name(new.from_company), '') || ' to '
                  || coalesce(public.company_name(new.to_company), '')
                  || ' · ' || new.period_label;
begin
  perform public.notify_approvers(new.from_company, 'finance', title, body, '/finance', new.created_by);
  perform public.notify_approvers(new.to_company, 'finance', title, body, '/finance', new.created_by);
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_finance_allocation() from public, anon, authenticated;
drop trigger if exists finance_allocations_notify on public.finance_allocations;
create trigger finance_allocations_notify after insert on public.finance_allocations
  for each row execute function public.notify_finance_allocation();

-- ---------- client requests ----------
create or replace function public.notify_client_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify_company(new.company_id, 'requests', 'New client request',
      new.title || ' · ' || coalesce(public.company_name(new.company_id), ''),
      '/requests', new.requested_by, null, '/clients');
  elsif new.status is distinct from old.status then
    perform public.notify_user(new.requested_by, new.company_id, 'requests',
      'Your request is now ' || replace(new.status::text, '_', ' '), new.title,
      '/account', auth.uid());
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_client_request() from public, anon, authenticated;
drop trigger if exists client_requests_notify on public.client_requests;
create trigger client_requests_notify after insert or update of status on public.client_requests
  for each row execute function public.notify_client_request();

create or replace function public.notify_client_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare req public.client_requests%rowtype;
begin
  select * into req from public.client_requests where id = new.request_id;
  if not found then return new; end if;
  if new.from_staff then
    perform public.notify_user(req.requested_by, new.company_id, 'requests',
      'Reply on your request', req.title || ': ' || left(new.body, 200), '/account', new.author_id);
  else
    perform public.notify_company(new.company_id, 'requests', 'Client replied',
      req.title || ': ' || left(new.body, 200), '/requests', new.author_id, null, '/clients');
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_client_reply() from public, anon, authenticated;
drop trigger if exists client_request_replies_notify on public.client_request_replies;
create trigger client_request_replies_notify after insert on public.client_request_replies
  for each row execute function public.notify_client_reply();

-- ---------- presentations: session started / ended ----------
create or replace function public.notify_presentation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text := public.person_name(new.presenter_id);
begin
  if tg_op = 'INSERT' and new.status = 'live' then
    if new.company_id is null then
      perform public.notify_all_staff('presentations', who || ' started a presentation', new.title, '/presentations', new.presenter_id);
    else
      perform public.notify_company(new.company_id, 'presentations', who || ' started a presentation', new.title, '/presentations', new.presenter_id);
    end if;
  elsif tg_op = 'UPDATE' and new.status = 'ended' and old.status <> 'ended' then
    if new.company_id is null then
      perform public.notify_all_staff('presentations', 'Presentation ended', new.title, '/presentations', auth.uid());
    else
      perform public.notify_company(new.company_id, 'presentations', 'Presentation ended', new.title, '/presentations', auth.uid());
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_presentation() from public, anon, authenticated;
drop trigger if exists presentation_sessions_notify on public.presentation_sessions;
create trigger presentation_sessions_notify after insert or update of status on public.presentation_sessions
  for each row execute function public.notify_presentation();

-- ---------- leave: requested (approvers), decided (the person) ----------
create or replace function public.notify_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify_approvers(new.company_id, 'approvals',
      public.person_name(new.user_id) || ' requested leave',
      new.leave_type || ' · ' || to_char(new.starts_on, 'DD Mon') || ' to ' || to_char(new.ends_on, 'DD Mon'),
      '/hr', new.user_id);
  elsif new.status is distinct from old.status and new.status in ('approved','rejected') then
    perform public.notify_user(new.user_id, new.company_id, 'approvals',
      'Leave ' || new.status,
      to_char(new.starts_on, 'DD Mon') || ' to ' || to_char(new.ends_on, 'DD Mon'),
      '/account', new.decided_by);
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_leave() from public, anon, authenticated;
drop trigger if exists hr_leave_notify on public.hr_leave_requests;
create trigger hr_leave_notify after insert or update of status on public.hr_leave_requests
  for each row execute function public.notify_leave();
