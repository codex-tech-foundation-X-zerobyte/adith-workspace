-- Meeting controls for the host: lock the room (no new people can come in) and a waiting room (the host lets each person in).
-- The waiting room list is only ever touched by the server with the service key, after it has checked that the caller is the host.

alter table public.meetings add column locked boolean not null default false, add column waiting_room boolean not null default false;

create table public.meeting_admissions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  who text not null check (char_length(who) between 3 and 80),               -- 'u:<user id>' or 'g:<guest key>'
  display_name text not null check (char_length(display_name) between 2 and 60),
  status text not null default 'pending' check (status in ('pending','admitted','denied')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (meeting_id, who)
);
alter table public.meeting_admissions enable row level security;
revoke all on public.meeting_admissions from anon, authenticated;

-- A locked meeting refuses everyone but its hosts, on the join page and when the key is issued.
create or replace function public.meeting_info(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype; host boolean;
begin
  m := public.meeting_for_join(p_code);
  host := m.created_by = auth.uid() or public.can_approve(m.company_id);
  if m.locked and not host then raise exception 'This meeting is locked by the host.'; end if;
  return jsonb_build_object('id', m.id, 'title', m.title, 'company', (select name from public.companies where id = m.company_id),
    'is_host', host, 'access', m.join_access, 'starts_at', m.starts_at, 'locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

create or replace function public.join_meeting(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; host boolean;
begin
  m := public.meeting_for_join(p_code);
  host := m.created_by = auth.uid() or public.can_approve(m.company_id);
  if m.locked and not host then raise exception 'This meeting is locked by the host.'; end if;
  perform public.log_event('meeting.joined', 'meeting', m.id::text, m.company_id, '{}');
  return jsonb_build_object('id', m.id, 'title', m.title, 'company', (select name from public.companies where id = m.company_id),
    'signal_key', m.signal_key, 'starts_at', m.starts_at, 'room_code', m.room_code, 'is_host', host, 'access', m.join_access,
    'locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

create or replace function public.meeting_public_info(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found then return null; end if;
  return jsonb_build_object('title', m.title, 'company', (select name from public.companies where id = m.company_id),
    'guests_allowed', m.join_access = 'link', 'open', public.meeting_is_open(m), 'ended', m.ended_at is not null, 'starts_at', m.starts_at,
    'locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

create or replace function public.meeting_guest_join(p_code text, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; nm text := btrim(coalesce(p_name, ''));
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if m.join_access <> 'link' then raise exception 'This meeting is not open to guests. Sign in to join.'; end if;
  if m.locked then raise exception 'This meeting is locked by the host.'; end if;
  if not public.meeting_is_open(m) then raise exception 'This meeting is not open yet.'; end if;
  if char_length(nm) not between 2 and 60 then raise exception 'Enter your name (2 to 60 characters).'; end if;
  if (select count(*) from public.meeting_guests g where g.meeting_id = m.id and g.joined_at > now() - interval '10 minutes') >= 300 then
    raise exception 'Too many guests are joining this meeting. Ask the host.'; end if;
  insert into public.meeting_guests (meeting_id, display_name) values (m.id, nm);
  return jsonb_build_object('id', m.id, 'title', m.title, 'company', (select name from public.companies where id = m.company_id));
end $$;

-- Host switches. Only a host (the creator or someone who can approve for the company) may change them; null leaves a switch as it is.
create function public.set_meeting_controls(p_code text, p_locked boolean default null, p_waiting boolean default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, ''))) and ended_at is null for update;
  if not found or not (m.created_by = auth.uid() or public.can_approve(m.company_id)) then raise exception 'Only the host can change this.'; end if;
  update public.meetings set locked = coalesce(p_locked, locked), waiting_room = coalesce(p_waiting, waiting_room) where id = m.id returning * into m;
  perform public.log_event('meeting.controls', 'meeting', m.id::text, m.company_id, jsonb_build_object('locked', m.locked, 'waiting_room', m.waiting_room));
  return jsonb_build_object('locked', m.locked, 'waiting_room', m.waiting_room);
end $$;

-- Waiting room, server only. A person asks to come in (once per meeting); the host later admits or denies.
create function public.meeting_wait_check(p_code text, p_who text, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; st text; nm text := btrim(coalesce(p_name, ''));
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if not public.meeting_is_open(m) then raise exception 'This meeting is not open yet.'; end if;
  select status into st from public.meeting_admissions where meeting_id = m.id and who = p_who;
  if st is not null then return st; end if;                       -- already asked: report where it stands
  if m.locked then raise exception 'This meeting is locked by the host.'; end if;
  if char_length(nm) not between 2 and 60 then raise exception 'Enter your name (2 to 60 characters).'; end if;
  if (select count(*) from public.meeting_admissions where meeting_id = m.id and status = 'pending') >= 200 then raise exception 'Too many people are waiting. Ask the host.'; end if;
  insert into public.meeting_admissions (meeting_id, who, display_name) values (m.id, p_who, nm);
  return 'pending';
end $$;

create function public.meeting_wait_list(p_code text) returns table (id uuid, name text, requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.display_name, a.created_at from public.meeting_admissions a join public.meetings m on m.id = a.meeting_id
  where m.room_code = lower(btrim(coalesce(p_code, ''))) and a.status = 'pending' order by a.created_at limit 200;
$$;

create function public.meeting_wait_decide(p_code text, p_id uuid, p_admit boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.meeting_admissions a set status = case when p_admit then 'admitted' else 'denied' end, decided_at = now()
  from public.meetings m where m.id = a.meeting_id and m.room_code = lower(btrim(coalesce(p_code, ''))) and a.id = p_id and a.status = 'pending';
  get diagnostics n = row_count; return n = 1;
end $$;

revoke all on function public.set_meeting_controls from public, anon;
revoke all on function public.meeting_wait_check, public.meeting_wait_list, public.meeting_wait_decide from public, anon, authenticated;
grant execute on function public.set_meeting_controls to authenticated;
grant execute on function public.meeting_wait_check, public.meeting_wait_list, public.meeting_wait_decide to service_role;
