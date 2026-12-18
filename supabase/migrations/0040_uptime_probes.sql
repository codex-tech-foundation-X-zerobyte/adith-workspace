-- Active uptime checks for the Super monitor. A registered project can now carry a public https address; a scheduled call
-- to /api/monitor/check visits it every few minutes, records the result and opens or closes a "site down" incident by itself.
-- Projects without an address keep working the old way (they send heartbeats and errors).

alter table public.monitor_projects
  add column url text check (url is null or (char_length(url) <= 500 and url ~* '^https://[^/\s]+')),
  add column keyword text check (keyword is null or char_length(keyword) between 1 and 80),
  add column last_checked_at timestamptz;

alter table public.monitor_incidents drop constraint monitor_incidents_source_check;
alter table public.monitor_incidents add constraint monitor_incidents_source_check check (source in ('error_burst','fatal','silence','manual','probe'));

create table public.monitor_checks (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  status_code int,
  latency_ms int,
  error text check (error is null or char_length(error) <= 300)
);
create index monitor_checks_recent on public.monitor_checks (project_id, checked_at desc);
alter table public.monitor_checks enable row level security;
create policy mc_read on public.monitor_checks for select to authenticated
  using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
revoke all on public.monitor_checks from anon;
revoke insert, update, delete on public.monitor_checks from authenticated;

-- Projects that are due for a check (called by the server with the service key).
create function public.monitor_due(p_force boolean default false)
returns table (id uuid, name text, url text, keyword text)
language sql security definer set search_path = '' as $$
  select p.id, p.name, p.url, p.keyword from public.monitor_projects p
  where p.url is not null and not p.paused
    and (p_force or p.last_checked_at is null or p.last_checked_at < now() - (p.interval_minutes * 60 - 20 || ' seconds')::interval)
  order by p.last_checked_at nulls first limit 200;
$$;
revoke all on function public.monitor_due from public, anon, authenticated;
grant execute on function public.monitor_due to service_role;

-- Stores one result. A success counts as a heartbeat (so uptime and latency charts keep working) and closes an open "site down"
-- incident. Two failures in a row open a critical incident; one failure alone is only recorded (a single blip is not an outage).
create function public.monitor_record_check(p_project uuid, p_ok boolean, p_status int, p_latency int, p_error text)
returns void language plpgsql security definer set search_path = '' as $$
declare h timestamptz := date_trunc('hour', now()); pname text; prev boolean;
begin
  select name into pname from public.monitor_projects where id = p_project and url is not null and not paused;
  if not found then return; end if;
  select ok into prev from public.monitor_checks where project_id = p_project order by checked_at desc limit 1;
  insert into public.monitor_checks (project_id, ok, status_code, latency_ms, error) values (p_project, p_ok, p_status, p_latency, left(p_error, 300));
  delete from public.monitor_checks where project_id = p_project and checked_at < now() - interval '90 days';
  update public.monitor_projects set last_checked_at = now() where id = p_project;
  if p_ok then
    insert into public.monitor_hourly as m (project_id, hour, events, errors, heartbeats, latency_sum, latency_n)
    values (p_project, h, 1, 0, 1, coalesce(p_latency, 0), case when p_latency is null then 0 else 1 end)
    on conflict (project_id, hour) do update set events = m.events + 1, heartbeats = m.heartbeats + 1,
      latency_sum = m.latency_sum + excluded.latency_sum, latency_n = m.latency_n + excluded.latency_n;
    update public.monitor_projects set last_seen_at = now(), latency_ms = coalesce(p_latency, latency_ms) where id = p_project;
    update public.monitor_incidents set status = 'resolved', resolved_at = now(), root_cause = 'The site answered again on the next check.'
      where project_id = p_project and source = 'probe' and status <> 'resolved';
  else
    insert into public.monitor_hourly as m (project_id, hour, events, errors) values (p_project, h, 1, 1)
    on conflict (project_id, hour) do update set events = m.events + 1, errors = m.errors + 1;
    if prev is false and not exists (select 1 from public.monitor_incidents where project_id = p_project and source = 'probe' and status <> 'resolved') then
      insert into public.monitor_incidents (project_id, title, severity, source)
      values (p_project, left('Site down: ' || pname || ' (' || coalesce(left(p_error, 120), 'no answer') || ')', 200), 'critical', 'probe');
    end if;
  end if;
end $$;
revoke all on function public.monitor_record_check from public, anon, authenticated;
grant execute on function public.monitor_record_check to service_role;

-- The "no signal" sweep must leave probed projects alone: their silence is already caught by the checks themselves.
create or replace function public.monitor_sweep() returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; c int;
begin
  if auth.uid() is not null and not public.is_hq() then return 0; end if;
  insert into public.monitor_incidents (project_id, title, severity, source)
  select p.id, 'No signal from ' || p.name, 'high', 'silence' from public.monitor_projects p
  where not p.paused and p.url is null and p.last_seen_at is not null and p.last_seen_at < now() - (p.interval_minutes * 3 || ' minutes')::interval
    and not exists (select 1 from public.monitor_incidents i where i.project_id = p.id and i.source = 'silence' and i.status <> 'resolved');
  get diagnostics c = row_count; n := n + c;
  update public.monitor_incidents i set status = 'resolved', resolved_at = now(), root_cause = 'Signal resumed automatically.'
  from public.monitor_projects p where p.id = i.project_id and i.source = 'silence' and i.status <> 'resolved' and p.last_seen_at > i.opened_at;
  get diagnostics c = row_count; n := n + c;
  update public.monitor_incidents i set escalation_level = case
      when now() - i.opened_at > 2 * (case i.severity when 'critical' then 5 when 'high' then 15 when 'medium' then 60 else 240 end || ' minutes')::interval then 2 else 1 end
  where i.status = 'open' and i.acknowledged_at is null
    and now() - i.opened_at > (case i.severity when 'critical' then 5 when 'high' then 15 when 'medium' then 60 else 240 end || ' minutes')::interval
    and i.escalation_level < case when now() - i.opened_at > 2 * (case i.severity when 'critical' then 5 when 'high' then 15 when 'medium' then 60 else 240 end || ' minutes')::interval then 2 else 1 end;
  get diagnostics c = row_count; n := n + c;
  return n;
end $$;
