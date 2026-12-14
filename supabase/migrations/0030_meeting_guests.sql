-- Guests in meetings. A meeting can be opened to "anyone with the link" so clients and visitors can join without an account.
-- Guests never touch the database directly: the Next.js server checks the link here, records who came, and issues a short-lived
-- media token. The people with accounts keep their own rules (company staff only, or anyone signed in, or anyone with the link).

alter table public.meetings drop constraint if exists meetings_join_access_check;
alter table public.meetings add constraint meetings_join_access_check check (join_access in ('staff','signed_in','link'));

-- one place decides whether a room is open right now
create function public.meeting_is_open(m public.meetings) returns boolean language sql stable set search_path = '' as $$
  select m.ended_at is null and now() >= m.starts_at - interval '30 minutes'
     and now() <= m.starts_at + make_interval(mins => m.duration_min) + interval '12 hours';
$$;

create or replace function public.meeting_for_join(p_code text) returns public.meetings language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to join a meeting.'; end if;
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if now() < m.starts_at - interval '30 minutes' then raise exception 'This meeting has not opened yet. It opens 30 minutes before the start.'; end if;
  if now() > m.starts_at + make_interval(mins => m.duration_min) + interval '12 hours' then raise exception 'This meeting is over.'; end if;
  if not (public.is_staff(m.company_id) or m.join_access in ('signed_in','link')) then
    raise exception 'You do not have access to this meeting. Ask the host to open it to people with the link.'; end if;
  return m;
end $$;

create table public.meeting_guests (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  joined_at timestamptz not null default now()
);
create index on public.meeting_guests (meeting_id, joined_at);
alter table public.meeting_guests enable row level security;
-- the company's staff can see who came as a guest (an attendance record)
create policy mg_read on public.meeting_guests for select to authenticated
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_staff(m.company_id)));
revoke all on public.meeting_guests from anon;
revoke insert, update, delete on public.meeting_guests from authenticated;

-- what a visitor's join page may show before they have joined: nothing but what the link holder needs
create function public.meeting_public_info(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found then return null; end if;
  return jsonb_build_object('title', m.title, 'company', (select name from public.companies where id = m.company_id),
    'guests_allowed', m.join_access = 'link', 'open', public.meeting_is_open(m), 'ended', m.ended_at is not null, 'starts_at', m.starts_at);
end $$;
revoke all on function public.meeting_public_info, public.meeting_is_open from public;
grant execute on function public.meeting_public_info to anon, authenticated, service_role;
grant execute on function public.meeting_is_open to anon, authenticated, service_role;

-- called only by the server, when a visitor has typed their name
create function public.meeting_guest_join(p_code text, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype; nm text := btrim(coalesce(p_name, ''));
begin
  select * into m from public.meetings where room_code = lower(btrim(coalesce(p_code, '')));
  if not found or m.ended_at is not null then raise exception 'This meeting link is not valid, or the meeting has ended.'; end if;
  if m.join_access <> 'link' then raise exception 'This meeting is not open to guests. Sign in to join.'; end if;
  if not public.meeting_is_open(m) then raise exception 'This meeting is not open yet.'; end if;
  if char_length(nm) not between 2 and 60 then raise exception 'Enter your name (2 to 60 characters).'; end if;
  if (select count(*) from public.meeting_guests g where g.meeting_id = m.id and g.joined_at > now() - interval '10 minutes') >= 300 then
    raise exception 'Too many guests are joining this meeting. Ask the host.'; end if;
  insert into public.meeting_guests (meeting_id, display_name) values (m.id, nm);
  return jsonb_build_object('id', m.id, 'title', m.title, 'company', (select name from public.companies where id = m.company_id));
end $$;
revoke all on function public.meeting_guest_join from public, anon, authenticated;
grant execute on function public.meeting_guest_join to service_role;
