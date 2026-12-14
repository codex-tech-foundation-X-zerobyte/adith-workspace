-- Live studio console. The picture itself is switched in the broadcast software (OBS or a hardware switcher) and carried by the
-- streaming provider; this records what the team has set, shows the scene label to viewers, and keeps an audit trail of every change.
alter table public.live_streams
  add column scene text not null default 'Intro' check (char_length(scene) between 1 and 40),
  add column sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) <= 12),
  add column active_source text check (char_length(active_source) <= 40);

create function public.live_console_update(p_id uuid, p_scene text default null, p_active_source text default null, p_public boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.live_streams%rowtype;
begin
  if not public.is_hq() then raise exception 'Only the HQ broadcast team can change a stream.'; end if;
  select * into s from public.live_streams where id = p_id for update;
  if not found then raise exception 'Stream not found.'; end if;
  if s.status = 'ended' then raise exception 'This stream has ended.'; end if;
  if p_scene is not null and char_length(btrim(p_scene)) not between 1 and 40 then raise exception 'Scene names are 1 to 40 characters.'; end if;
  if p_active_source is not null and not exists (select 1 from jsonb_array_elements(s.sources) x where x ->> 'name' = p_active_source) then raise exception 'That source is not on the list.'; end if;
  update public.live_streams set scene = coalesce(btrim(p_scene), scene), active_source = coalesce(p_active_source, active_source), is_public = coalesce(p_public, is_public) where id = p_id;
  perform public.log_event('live.console', 'live_stream', p_id::text, null, jsonb_build_object('scene', p_scene, 'source', p_active_source, 'public', p_public));
end $$;

create function public.live_set_sources(p_id uuid, p_sources jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb;
begin
  if not public.is_hq() then raise exception 'Only the HQ broadcast team can change a stream.'; end if;
  if jsonb_typeof(p_sources) <> 'array' or jsonb_array_length(p_sources) > 12 then raise exception 'A stream can have up to 12 sources.'; end if;
  for x in select * from jsonb_array_elements(p_sources) loop
    if char_length(btrim(coalesce(x ->> 'name', ''))) not between 1 and 40 or coalesce(x ->> 'kind', '') not in ('Camera','Screen','Encoder','Remote guest','Media file') then raise exception 'Each source needs a name and a type.'; end if;
  end loop;
  update public.live_streams set sources = p_sources, active_source = case when active_source is not null and exists (select 1 from jsonb_array_elements(p_sources) y where y ->> 'name' = active_source) then active_source end where id = p_id and status <> 'ended';
  if not found then raise exception 'Stream not found or already ended.'; end if;
  perform public.log_event('live.sources', 'live_stream', p_id::text, null, jsonb_build_object('count', jsonb_array_length(p_sources)));
end $$;
revoke all on function public.live_console_update, public.live_set_sources from public, anon; grant execute on function public.live_console_update, public.live_set_sources to authenticated;
