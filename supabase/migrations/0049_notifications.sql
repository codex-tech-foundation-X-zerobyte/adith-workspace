-- Notifications in app and out of app (Samuel, 2026-12-20), in the Codex Tech Foundation shape.
-- In app: office_notifications (0045) gains kind + actor, and triggers now create rows for task
-- assigned/done/commented, meetings, approvals and decisions. Out of app: Web Push through
-- push_subscriptions + notification_preferences, a dispatch trigger (pg_net) to the push-dispatch
-- edge function authenticated by a shared secret, focused-tab suppression in the service worker.
-- Nothing here can fail the write that triggered it: dispatch is wrapped, notify inserts are plain.
create extension if not exists pg_net with schema extensions;

alter table public.office_notifications
  add column if not exists kind text not null default 'general',
  add column if not exists actor_id uuid references auth.users(id) on delete set null;
create index if not exists office_notifications_unread on public.office_notifications (recipient_id, read_at, created_at desc);

-- ---------- devices + preferences ----------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text unique not null check (char_length(endpoint) <= 2000),
  subscription jsonb not null,
  user_agent text check (char_length(user_agent) <= 300),
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy push_subs_own on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_subs_delete_own on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke insert, update on public.push_subscriptions from anon, authenticated;

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push boolean not null default true,
  events jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
create policy notif_prefs_own on public.notification_preferences for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.notification_preferences from anon, authenticated;

-- single private row: where the database sends push events, and the shared secret. No policies.
create table public.push_settings (
  id boolean primary key default true check (id),
  function_url text not null,
  webhook_secret text not null,
  updated_at timestamptz not null default now()
);
alter table public.push_settings enable row level security;
revoke all on public.push_settings from anon, authenticated;

-- A browser belongs to whoever is signed in on it now: registering takes the endpoint over.
create function public.register_push_subscription(p_endpoint text, p_subscription jsonb, p_user_agent text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_endpoint is null or char_length(p_endpoint) > 2000 or p_endpoint !~ '^https://' then
    raise exception 'Invalid push endpoint.' using errcode = '22023'; end if;
  insert into public.push_subscriptions (user_id, endpoint, subscription, user_agent)
  values (auth.uid(), p_endpoint, p_subscription, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = auth.uid(), subscription = excluded.subscription, user_agent = excluded.user_agent, updated_at = now();
  insert into public.notification_preferences (user_id, push) values (auth.uid(), true)
  on conflict (user_id) do update set push = true, updated_at = now();
end $$;
revoke all on function public.register_push_subscription(text, jsonb, text) from public, anon;
grant execute on function public.register_push_subscription(text, jsonb, text) to authenticated;

create function public.unregister_push_subscription(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end $$;
revoke all on function public.unregister_push_subscription(text) from public, anon;
grant execute on function public.unregister_push_subscription(text) to authenticated;

create function public.set_notification_preferences(p_push boolean, p_events jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.notification_preferences (user_id, push, events)
  values (auth.uid(), coalesce(p_push, true), coalesce(p_events, '{}'::jsonb))
  on conflict (user_id) do update set push = excluded.push, events = excluded.events, updated_at = now();
end $$;
revoke all on function public.set_notification_preferences(boolean, jsonb) from public, anon;
grant execute on function public.set_notification_preferences(boolean, jsonb) to authenticated;

-- ---------- creating notifications ----------
-- One path: respects the recipient's in-app preference for the kind (general always arrives).
create function public.notify_user(p_recipient uuid, p_company uuid, p_kind text, p_title text, p_body text, p_href text, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = p_actor then return; end if;
  if p_kind <> 'general' and exists (
    select 1 from public.notification_preferences np
    where np.user_id = p_recipient and (np.events -> p_kind ->> 'in_app') = 'false') then return; end if;
  insert into public.office_notifications (recipient_id, company_id, kind, title, body, href, actor_id)
  values (p_recipient, p_company, p_kind, left(p_title, 200), left(p_body, 1000), left(p_href, 500), p_actor);
exception when others then return;  -- a notification must never fail the work that caused it
end $$;
revoke all on function public.notify_user(uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;

create function public.company_staff(p_company uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct m.user_id from public.memberships m
  where (m.company_id = p_company and m.role in ('company_admin','manager','member'))
     or (m.company_id is null and m.role in ('group_owner','group_admin'));
$$;
revoke all on function public.company_staff(uuid) from public, anon, authenticated;

create function public.company_slug(p_company uuid) returns text
language sql stable security definer set search_path = '' as $$
  select slug from public.companies where id = p_company;
$$;
revoke all on function public.company_slug(uuid) from public, anon, authenticated;

-- task assigned (replaces the 0045 version: kind, actor, company-aware href)
create or replace function public.notify_task_assignee() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or old.assignee_id is distinct from new.assignee_id) then
    perform public.notify_user(new.assignee_id, new.company_id, 'tasks', 'Task assigned to you', new.title,
      case when exists (select 1 from public.memberships m where m.user_id = new.assignee_id and m.company_id is null)
        then '/hq/tasks' else '/c/' || public.company_slug(new.company_id) || '/tasks' end,
      coalesce(new.created_by, auth.uid()));
  end if;
  return new;
end $$;

-- task marked done: tell the creator (and the assignee if someone else closed it)
create function public.notify_task_done() returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if new.status = 'done' and old.status <> 'done' then
    perform public.notify_user(new.created_by, new.company_id, 'tasks', 'Task done', new.title, '/hq/tasks', actor);
    if new.assignee_id is distinct from new.created_by then
      perform public.notify_user(new.assignee_id, new.company_id, 'tasks', 'Task done', new.title,
        case when exists (select 1 from public.memberships m where m.user_id = new.assignee_id and m.company_id is null)
          then '/hq/tasks' else '/c/' || public.company_slug(new.company_id) || '/tasks' end, actor);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.notify_task_done() from public, anon, authenticated;
drop trigger if exists tasks_notify_done on public.tasks;
create trigger tasks_notify_done after update of status on public.tasks for each row execute function public.notify_task_done();

-- task commented / submitted with a note: tell assignee and creator, never the author
create function public.notify_task_comment() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.tasks%rowtype;
begin
  select * into t from public.tasks where id = new.task_id;
  if not found then return new; end if;
  perform public.notify_user(t.assignee_id, t.company_id, 'tasks', 'New comment on your task', t.title || ': ' || left(new.body, 200), '/hq/tasks', new.author_id);
  if t.created_by is distinct from t.assignee_id then
    perform public.notify_user(t.created_by, t.company_id, 'tasks', 'New comment on a task', t.title || ': ' || left(new.body, 200), '/hq/tasks', new.author_id);
  end if;
  return new;
end $$;
revoke all on function public.notify_task_comment() from public, anon, authenticated;
drop trigger if exists task_comments_notify on public.task_comments;
create trigger task_comments_notify after insert on public.task_comments for each row execute function public.notify_task_comment();

-- meeting scheduled: company staff
create function public.notify_meeting() returns trigger language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  for r in select public.company_staff(new.company_id) loop
    perform public.notify_user(r, new.company_id, 'meetings', 'Meeting scheduled', new.title,
      case when exists (select 1 from public.memberships m where m.user_id = r and m.company_id is null)
        then '/hq/meetings' else '/c/' || public.company_slug(new.company_id) || '/meetings' end, new.created_by);
  end loop;
  return new;
end $$;
revoke all on function public.notify_meeting() from public, anon, authenticated;
drop trigger if exists meetings_notify on public.meetings;
create trigger meetings_notify after insert on public.meetings for each row execute function public.notify_meeting();

-- approval requested: people who can approve; decided: the requester
create function public.notify_approval() returns trigger language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if tg_op = 'INSERT' then
    for r in select distinct m.user_id from public.memberships m
             where (m.company_id = new.company_id and m.role in ('company_admin','manager'))
                or (m.company_id is null and m.role in ('group_owner','group_admin')) loop
      perform public.notify_user(r, new.company_id, 'approvals', 'Approval requested', new.title, '/hq/approvals', new.requested_by);
    end loop;
  elsif new.status <> old.status and new.status in ('approved','rejected') then
    perform public.notify_user(new.requested_by, new.company_id, 'approvals',
      'Approval ' || new.status, new.title, '/hq/approvals', new.decided_by);
  end if;
  return new;
end $$;
revoke all on function public.notify_approval() from public, anon, authenticated;
drop trigger if exists approvals_notify on public.approvals;
create trigger approvals_notify after insert or update of status on public.approvals for each row execute function public.notify_approval();

-- decision / announcement posted: company staff
create function public.notify_decision() returns trigger language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  for r in select public.company_staff(new.company_id) loop
    perform public.notify_user(r, new.company_id, 'announcements', 'New decision posted', new.title,
      case when exists (select 1 from public.memberships m where m.user_id = r and m.company_id is null)
        then '/hq/decisions' else '/c/' || public.company_slug(new.company_id) || '/decisions' end, new.created_by);
  end loop;
  return new;
end $$;
revoke all on function public.notify_decision() from public, anon, authenticated;
drop trigger if exists decisions_notify on public.office_decisions;
create trigger decisions_notify after insert on public.office_decisions for each row execute function public.notify_decision();

-- ---------- push dispatch hand-off (never fails the original insert) ----------
create function public.dispatch_push() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare s public.push_settings;
begin
  select * into s from public.push_settings where id;
  if not found then return null; end if;
  perform net.http_post(
    url := s.function_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s.webhook_secret),
    body := jsonb_build_object('type', tg_op, 'table', tg_table_name, 'record', to_jsonb(new)));
  return null;
exception when others then return null;
end $$;
revoke all on function public.dispatch_push() from public, anon, authenticated;

drop trigger if exists push_on_notification on public.office_notifications;
create trigger push_on_notification after insert on public.office_notifications for each row execute function public.dispatch_push();
drop trigger if exists push_on_message on public.messages;
create trigger push_on_message after insert on public.messages for each row execute function public.dispatch_push();
drop trigger if exists push_on_direct_message on public.direct_messages;
create trigger push_on_direct_message after insert on public.direct_messages for each row execute function public.dispatch_push();
