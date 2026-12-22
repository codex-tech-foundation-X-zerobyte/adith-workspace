-- Livestream fixes (Samuel, 22 Dec 2026): comments show on screen straight
-- away (manager hides/removes/spotlights after), and viewers can like the
-- broadcast once per device/session per broadcast.
alter table public.live_comments add column if not exists session_hash text;
alter table public.live_comments alter column status set default 'approved';
drop policy if exists live_comments_ask on public.live_comments;
create policy live_comments_ask on public.live_comments
  for insert to anon, authenticated with check (status = 'approved');
create index if not exists live_comments_session_idx
  on public.live_comments (session_hash, created_at desc);

create table if not exists public.live_likes (
  id uuid primary key default gen_random_uuid(),
  broadcast_started_at timestamptz not null,
  session_hash text not null check (char_length(session_hash) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (broadcast_started_at, session_hash)
);
create index if not exists live_likes_broadcast_idx
  on public.live_likes (broadcast_started_at);
alter table public.live_likes enable row level security;
-- Anyone may read the like count. A like may only be added for the
-- broadcast that is actually live right now, so counts reset per broadcast.
drop policy if exists live_likes_public_read on public.live_likes;
create policy live_likes_public_read on public.live_likes
  for select to anon, authenticated using (true);
drop policy if exists live_likes_like_live on public.live_likes;
create policy live_likes_like_live on public.live_likes
  for insert to anon, authenticated with check (
    exists (
      select 1 from public.live_broadcast b
      where b.id = 1 and b.status = 'live'
        and b.started_at = broadcast_started_at
    )
  );
revoke update, delete on public.live_likes from anon, authenticated;
grant select, insert on public.live_likes to anon, authenticated;
