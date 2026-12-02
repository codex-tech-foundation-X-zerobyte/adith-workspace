-- Live studio: HQ runs live streams (launches, presentations); anyone can watch the public ones.
-- The video itself is carried by a streaming provider. Cameras and encoders (OBS, hardware encoders, ATEM) send to the
-- provider's ingest address; the provider gives back a player address that the public page embeds.
create type public.live_status as enum ('scheduled','live','ended');

create table public.live_streams (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 160),
  description text check (char_length(description) <= 2000),
  status public.live_status not null default 'scheduled',
  scheduled_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  -- only players from these providers can be embedded on the public page
  playback_url text check (playback_url is null or playback_url ~
    '^https://(iframe\.videodelivery\.net|[a-z0-9-]+\.cloudflarestream\.com|player\.mux\.com|www\.youtube-nocookie\.com/embed|player\.vimeo\.com/video)/[A-Za-z0-9_./?=&%-]+$'),
  is_public boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.live_streams (status, scheduled_at);

-- ingest address and stream key are secrets: HQ only, never readable by visitors
create table public.live_stream_ingest (
  stream_id uuid primary key references public.live_streams(id) on delete cascade,
  ingest_url text not null check (ingest_url ~ '^(rtmps?|srt)://[^\s]+$'),
  stream_key text check (char_length(stream_key) <= 300)
);

alter table public.live_streams enable row level security;
alter table public.live_stream_ingest enable row level security;
create policy live_public_read on public.live_streams for select to anon, authenticated using (is_public or public.is_hq());
create policy live_hq_write on public.live_streams for all to authenticated using (public.is_hq()) with check (public.is_hq());
create policy live_ingest_hq on public.live_stream_ingest for all to authenticated using (public.is_hq()) with check (public.is_hq());
revoke all on public.live_stream_ingest from anon;

-- go live / end the stream; always audited, and a finished stream cannot be restarted
create function public.live_set_status(p_id uuid, p_status public.live_status) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams%rowtype;
begin
  if not public.is_hq() then raise exception 'not allowed'; end if;
  select * into s from public.live_streams where id = p_id for update;
  if not found then raise exception 'unknown stream'; end if;
  if not ((s.status = 'scheduled' and p_status = 'live') or (s.status = 'live' and p_status = 'ended')) then
    raise exception 'invalid change'; end if;
  update public.live_streams set status = p_status,
    started_at = case when p_status = 'live' then now() else started_at end,
    ended_at = case when p_status = 'ended' then now() else ended_at end where id = p_id;
  perform public.log_event('live.'||p_status::text,'live_stream',p_id::text,null,jsonb_build_object('title',s.title));
end $$;
revoke all on function public.live_set_status from public, anon;
grant execute on function public.live_set_status to authenticated;

create function public.audit_live_created() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_event('live.created','live_stream',new.id::text,null,jsonb_build_object('title',new.title));
  return new;
end $$;
create trigger live_streams_audit after insert on public.live_streams for each row execute function public.audit_live_created();
