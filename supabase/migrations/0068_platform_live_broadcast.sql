-- Platform livestream: ADITH itself broadcasts. The host starts live in the
-- HQ Live studio, publishes camera/screen to the LiveKit room 'adith-live',
-- and the public watches on the landing page and /live with subscribe-only
-- tokens. YouTube is an optional mirror only. One broadcast row.
create table public.live_broadcast (
  id int primary key default 1 check (id = 1),
  status text not null default 'offline' check (status in ('offline', 'live')),
  title text not null default 'ADITH live' check (char_length(title) between 1 and 160),
  scene text not null default 'camera' check (scene in ('camera', 'camera2', 'screen', 'camera-screen')),
  host_id uuid references auth.users(id) on delete set null,
  started_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.live_broadcast (id) values (1) on conflict (id) do nothing;
alter table public.live_broadcast enable row level security;
-- Anyone may read whether ADITH is live (drives hero/header/landing realtime).
create policy live_broadcast_public_read on public.live_broadcast
  for select to anon, authenticated using (true);
-- Only HQ (Samuel/founders) may start, end or switch the broadcast.
create policy live_broadcast_hq_write on public.live_broadcast
  for update to authenticated using (public.is_hq()) with check (public.is_hq());

-- Viewer comments for the platform broadcast. Manager (HQ) approves,
-- spotlights one onto the public live overlay, or hides/removes.
create table public.live_comments (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Guest' check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 2 and 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'spotlight', 'hidden')),
  created_at timestamptz not null default now()
);
create index live_comments_status_idx on public.live_comments (status, created_at desc);
alter table public.live_comments enable row level security;
create policy live_comments_ask on public.live_comments
  for insert to anon, authenticated with check (status = 'pending');
create policy live_comments_public_read on public.live_comments
  for select to anon, authenticated using (status in ('approved', 'spotlight') or public.is_hq());
create policy live_comments_hq_update on public.live_comments
  for update to authenticated using (public.is_hq()) with check (public.is_hq());
create policy live_comments_hq_delete on public.live_comments
  for delete to authenticated using (public.is_hq());
revoke update, delete on public.live_comments from anon;
grant select on public.live_broadcast to anon, authenticated;
grant update on public.live_broadcast to authenticated;
grant select, insert on public.live_comments to anon, authenticated;
grant update, delete on public.live_comments to authenticated;
