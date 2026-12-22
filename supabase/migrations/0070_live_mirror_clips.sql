-- YouTube mirror (LiveKit egress RTMP) state + clip markers.
-- Clip markers are storage-light: timestamp/title/scene only, no video
-- stored on ADITH. When the YouTube mirror is on, YouTube keeps the VOD
-- and markers become timestamp links into it.
alter table public.live_broadcast
  add column if not exists youtube_egress_id text,
  add column if not exists youtube_mirror_started_at timestamptz;

create table if not exists public.live_clip_markers (
  id uuid primary key default gen_random_uuid(),
  broadcast_started_at timestamptz,
  title text not null check (char_length(title) between 1 and 160),
  scene text not null default 'camera' check (scene in ('camera', 'camera2', 'screen', 'camera-screen')),
  kind text not null default 'manual' check (kind in ('manual', 'scene', 'comment-spike')),
  offset_seconds int not null default 0 check (offset_seconds >= 0),
  youtube_video_id text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists live_clip_markers_created_idx
  on public.live_clip_markers (created_at desc);
alter table public.live_clip_markers enable row level security;
drop policy if exists live_clip_markers_hq_read on public.live_clip_markers;
create policy live_clip_markers_hq_read on public.live_clip_markers
  for select to authenticated using (public.is_hq());
drop policy if exists live_clip_markers_hq_write on public.live_clip_markers;
create policy live_clip_markers_hq_write on public.live_clip_markers
  for insert to authenticated with check (public.is_hq());
drop policy if exists live_clip_markers_hq_delete on public.live_clip_markers;
create policy live_clip_markers_hq_delete on public.live_clip_markers
  for delete to authenticated using (public.is_hq());
-- Auto markers (scene change by HQ, comment spike from viewers) may be
-- inserted only while a broadcast is actually live, kinds limited.
drop policy if exists live_clip_markers_auto on public.live_clip_markers;
create policy live_clip_markers_auto on public.live_clip_markers
  for insert to anon, authenticated with check (
    kind in ('scene', 'comment-spike')
    and exists (select 1 from public.live_broadcast b where b.id = 1 and b.status = 'live')
  );
revoke select, update, delete on public.live_clip_markers from anon;
grant select, insert, delete on public.live_clip_markers to authenticated;
grant insert on public.live_clip_markers to anon;
