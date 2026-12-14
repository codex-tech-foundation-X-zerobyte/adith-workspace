-- Meeting rooms: every meeting gets a private link, and the people allowed in can join a voice or video call, mute,
-- turn the camera off and share their screen. The media goes directly between browsers (WebRTC); the database only
-- decides who may enter and hands out the key of the signalling channel, so the link alone is not enough to listen in.

create function public.new_room_code() returns text language sql volatile set search_path = '' as $$
  select substr(h, 1, 4) || '-' || substr(h, 5, 4) || '-' || substr(h, 9, 4) || '-' || substr(h, 18, 4)
  from (select replace(gen_random_uuid()::text, '-', '') as h) x;   -- 64 random bits
$$;
alter table public.meetings
  add column room_code text not null default public.new_room_code() unique,
  add column signal_key uuid not null default gen_random_uuid(),
  add column join_access text not null default 'staff' check (join_access in ('staff','signed_in')),
  add column ended_at timestamptz;


-- people cannot choose their own link or key, or reopen an ended meeting, by writing the table directly
create function public.meetings_protect_room() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.room_code := public.new_room_code(); new.signal_key := gen_random_uuid(); new.ended_at := null;
    else new.room_code := old.room_code; new.signal_key := old.signal_key; new.ended_at := old.ended_at; end if;
  end if;
  return new;
end $$;
create trigger meetings_protect_room before insert or update on public.meetings for each row execute function public.meetings_protect_room();

-- the one place that decides who may enter a room
create function public.meeting_for_join(p_code text) returns public.meetings language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to join a meeting.'; end if;
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if now() < m.starts_at - interval '30 minutes' then raise exception 'This meeting has not opened yet. It opens 30 minutes before the start.'; end if;
  if now() > m.starts_at + make_interval(mins => m.duration_min) + interval '12 hours' then raise exception 'This meeting is over.'; end if;
  if not (public.is_staff(m.company_id) or m.join_access = 'signed_in') then
    raise exception 'You do not have access to this meeting. Ask the host to open it to people with the link.'; end if;
  return m;
end $$;

create function public.join_meeting(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  m := public.meeting_for_join(p_code);
  perform public.log_event('meeting.joined', 'meeting', m.id::text, m.company_id, '{}');
  return jsonb_build_object('id', m.id, 'title', m.title, 'company', (select name from public.companies where id = m.company_id),
    'signal_key', m.signal_key, 'starts_at', m.starts_at, 'room_code', m.room_code,
    'is_host', m.created_by = auth.uid() or public.can_approve(m.company_id), 'access', m.join_access);
end $$;

-- what the join page needs before anyone has joined: no key, nothing logged
create function public.meeting_info(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  m := public.meeting_for_join(p_code);
  return jsonb_build_object('id', m.id, 'title', m.title, 'company', (select name from public.companies where id = m.company_id),
    'is_host', m.created_by = auth.uid() or public.can_approve(m.company_id), 'access', m.join_access, 'starts_at', m.starts_at);
end $$;

-- names for the people in the room (only for someone allowed in)
create function public.meeting_names(p_code text, p_ids uuid[]) returns table (id uuid, name text) language plpgsql security definer set search_path = '' as $$
begin
  perform public.meeting_for_join(p_code);
  return query select p.id, coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'Guest')
    from public.profiles p where p.id = any (p_ids[1:50]);
end $$;

create function public.end_meeting(p_code text) returns void language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, ''))) for update;
  if not found or not (m.created_by = auth.uid() or public.can_approve(m.company_id)) then raise exception 'Only the host can end the meeting.'; end if;
  update public.meetings set ended_at = now() where id = m.id and ended_at is null;
  perform public.log_event('meeting.ended', 'meeting', m.id::text, m.company_id, '{}');
end $$;

-- a new link and a new signalling key: anyone holding the old link can no longer enter
create function public.reset_meeting_link(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; code text := public.new_room_code();
begin
  select * into m from public.meetings where id = p_id for update;
  if not found or not (m.created_by = auth.uid() or public.can_approve(m.company_id)) then raise exception 'Only the host can reset the link.'; end if;
  update public.meetings set room_code = code, signal_key = gen_random_uuid(), ended_at = null where id = p_id;
  perform public.log_event('meeting.link_reset', 'meeting', p_id::text, m.company_id, '{}');
  return code;
end $$;

revoke all on function public.meeting_for_join, public.meeting_info, public.join_meeting, public.meeting_names, public.end_meeting, public.reset_meeting_link, public.new_room_code from public, anon;
grant execute on function public.join_meeting, public.meeting_info, public.meeting_names, public.end_meeting, public.reset_meeting_link to authenticated;
grant execute on function public.new_room_code to authenticated;
