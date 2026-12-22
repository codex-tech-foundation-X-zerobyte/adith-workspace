-- Multi-guest livestream (TikTok-style): manager invites guests by link,
-- approves them, guests publish camera/mic (camera optional — name +
-- profile picture tile when off), manager can mute/remove.
create table if not exists public.live_guests (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (char_length(token_hash) = 64),
  name text check (name is null or char_length(name) between 1 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  status text not null default 'invited'
    check (status in ('invited', 'pending', 'approved', 'active', 'rejected', 'removed', 'left')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists live_guests_status_idx on public.live_guests (status, created_at desc);
alter table public.live_guests enable row level security;
drop policy if exists live_guests_hq_all on public.live_guests;
create policy live_guests_hq_all on public.live_guests
  for all to authenticated using (public.is_hq()) with check (public.is_hq());
revoke all on public.live_guests from anon;
grant select, insert, update, delete on public.live_guests to authenticated;

-- Guest-side access only through token-checked functions: the raw invite
-- token never touches the database, only its SHA-256 hash.
create or replace function public.live_guest_request(p_hash text, p_name text, p_avatar text)
returns table (id uuid, status text, name text, avatar_url text)
language plpgsql security definer set search_path = public as $$
begin
  update public.live_guests g
     set name = left(coalesce(nullif(trim(p_name), ''), 'Guest'), 60),
         avatar_url = nullif(left(coalesce(p_avatar, ''), 500), ''),
         status = case when g.status = 'invited' then 'pending' else g.status end,
         updated_at = now()
   where g.token_hash = p_hash and g.status in ('invited', 'pending', 'approved', 'active');
  return query select g.id, g.status, g.name, g.avatar_url
    from public.live_guests g where g.token_hash = p_hash;
end $$;
create or replace function public.live_guest_status(p_hash text)
returns table (id uuid, status text, name text, avatar_url text)
language sql security definer set search_path = public as $$
  select g.id, g.status, g.name, g.avatar_url
    from public.live_guests g where g.token_hash = p_hash;
$$;
revoke all on function public.live_guest_request(text, text, text) from public;
revoke all on function public.live_guest_status(text) from public;
grant execute on function public.live_guest_request(text, text, text) to anon, authenticated;
grant execute on function public.live_guest_status(text) to anon, authenticated;
