-- Unlisted YouTube test streams are invisible on the channel's public /live
-- page, so HQ pastes the watch link in the Live studio and the site checks
-- that exact video. One row only. This stores the public watch link's video
-- id, never a stream key. Public streams still auto-detect; private never show.
create table public.live_youtube_link (
  id int primary key default 1 check (id = 1),
  video_id text not null check (video_id ~ '^[\w-]{6,20}$'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.live_youtube_link enable row level security;
-- The public site reads it (anon) to embed the stream Samuel chose to show.
create policy live_youtube_link_public_read on public.live_youtube_link
  for select to anon, authenticated using (true);
create policy live_youtube_link_hq_write on public.live_youtube_link
  for all to authenticated using (public.is_hq()) with check (public.is_hq());
