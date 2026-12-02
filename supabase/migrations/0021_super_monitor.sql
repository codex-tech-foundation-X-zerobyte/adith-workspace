-- Super monitor: the group's own apps and websites report in, and incidents are opened, acknowledged, escalated and resolved here.
-- Projects send events to the monitor-ingest function with a key. Only counts and redacted error text are stored.

create table public.monitor_projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  kind text not null default 'website' check (kind in ('website','app','api')),
  interval_minutes int not null default 5 check (interval_minutes between 1 and 60),
  error_threshold int not null default 10 check (error_threshold between 1 and 1000),
  paused boolean not null default false,
  last_seen_at timestamptz,
  latency_ms int,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);
create table public.monitor_keys (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  prefix text not null,
  token_hash text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table public.monitor_hourly (
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  hour timestamptz not null,
  events int not null default 0, errors int not null default 0, heartbeats int not null default 0,
  latency_sum bigint not null default 0, latency_n int not null default 0,
  primary key (project_id, hour)
);
create table public.monitor_error_groups (
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  fingerprint text not null,
  message text not null,
  count bigint not null default 0,
  window_start timestamptz not null default now(), window_count int not null default 0,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  primary key (project_id, fingerprint)
);
create table public.monitor_incidents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  severity text not null check (severity in ('critical','high','medium','low')),
  status text not null default 'open' check (status in ('open','acknowledged','investigating','fixing','monitoring','resolved')),
  source text not null check (source in ('error_burst','fatal','silence','manual')),
  fingerprint text,
  root_cause text,
  opened_at timestamptz not null default now(),
  acknowledged_at timestamptz, acknowledged_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  escalation_level smallint not null default 0 check (escalation_level between 0 and 2)
);
create index monitor_incidents_open on public.monitor_incidents (project_id) where status <> 'resolved';
create table public.monitor_notes (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.monitor_incidents(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.monitor_projects enable row level security;
alter table public.monitor_keys enable row level security;
alter table public.monitor_hourly enable row level security;
alter table public.monitor_error_groups enable row level security;
alter table public.monitor_incidents enable row level security;
alter table public.monitor_notes enable row level security;

-- staff of the company (and HQ) can read; only company admins (and HQ) register projects and keys; nothing else is written directly
create policy mp_read on public.monitor_projects for select to authenticated using (public.is_staff(company_id));
create policy mp_write on public.monitor_projects for all to authenticated using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));
create policy mk_admin on public.monitor_keys for all to authenticated
  using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_company_admin(p.company_id)))
  with check (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_company_admin(p.company_id)));
create policy mh_read on public.monitor_hourly for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
create policy meg_read on public.monitor_error_groups for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
create policy mi_read on public.monitor_incidents for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
create policy mn_read on public.monitor_notes for select to authenticated using (exists (select 1 from public.monitor_incidents i join public.monitor_projects p on p.id = i.project_id where i.id = incident_id and public.is_staff(p.company_id)));
revoke all on public.monitor_projects, public.monitor_keys, public.monitor_hourly, public.monitor_error_groups, public.monitor_incidents, public.monitor_notes from anon;
-- the stored key hash never leaves the database
revoke select on public.monitor_keys from authenticated;
grant select (id, project_id, prefix, created_by, created_at, revoked_at) on public.monitor_keys to authenticated;

-- Called only by the monitor-ingest function (service role). Events: [{type, message?, fingerprint?, fatal?, latency_ms?}]
create function public.monitor_ingest(p_project uuid, p_events jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare e jsonb; n int := 0; h timestamptz := date_trunc('hour', now()); thr int; fp text; wc int; lat int; msg text; is_err boolean;
begin
  select error_threshold into thr from public.monitor_projects where id = p_project and not paused;
  if not found then return 0; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    n := n + 1;
    is_err := (e->>'type') = 'error';
    lat := nullif(e->>'latency_ms','')::int;
    insert into public.monitor_hourly as m (project_id, hour, events, errors, heartbeats, latency_sum, latency_n)
    values (p_project, h, 1, case when is_err then 1 else 0 end, case when (e->>'type') = 'heartbeat' then 1 else 0 end, coalesce(lat,0), case when lat is null then 0 else 1 end)
    on conflict (project_id, hour) do update set events = m.events + 1, errors = m.errors + excluded.errors, heartbeats = m.heartbeats + excluded.heartbeats,
      latency_sum = m.latency_sum + excluded.latency_sum, latency_n = m.latency_n + excluded.latency_n;
    update public.monitor_projects set last_seen_at = now(), latency_ms = coalesce(lat, latency_ms) where id = p_project;
    if is_err then
      fp := left(coalesce(e->>'fingerprint', 'unknown'), 64); msg := left(coalesce(e->>'message', 'Error'), 300);
      insert into public.monitor_error_groups as g (project_id, fingerprint, message, count, window_start, window_count)
      values (p_project, fp, msg, 1, now(), 1)
      on conflict (project_id, fingerprint) do update set count = g.count + 1, last_seen = now(),
        window_count = case when g.window_start < now() - interval '10 minutes' then 1 else g.window_count + 1 end,
        window_start = case when g.window_start < now() - interval '10 minutes' then now() else g.window_start end
      returning window_count into wc;
      if not exists (select 1 from public.monitor_incidents where project_id = p_project and fingerprint = fp and status <> 'resolved') then
        if coalesce((e->>'fatal')::boolean, false) then
          insert into public.monitor_incidents (project_id, title, severity, source, fingerprint) values (p_project, left('Fatal error: ' || msg, 200), 'critical', 'fatal', fp);
        elsif wc >= thr then
          insert into public.monitor_incidents (project_id, title, severity, source, fingerprint) values (p_project, left('Repeated error: ' || msg, 200), 'high', 'error_burst', fp);
        end if;
      end if;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.monitor_ingest from public, anon, authenticated;
grant execute on function public.monitor_ingest to service_role;

-- Opens "no signal" incidents, closes them when the signal returns, and escalates unacknowledged ones.
-- Run it on a schedule (see README) or let the Super monitor page call it when someone looks.
create function public.monitor_sweep() returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; c int;
begin
  if auth.uid() is not null and not public.is_hq() then return 0; end if;
  insert into public.monitor_incidents (project_id, title, severity, source)
  select p.id, 'No signal from ' || p.name, 'high', 'silence' from public.monitor_projects p
  where not p.paused and p.last_seen_at is not null and p.last_seen_at < now() - (p.interval_minutes * 3 || ' minutes')::interval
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
revoke all on function public.monitor_sweep from public, anon;
grant execute on function public.monitor_sweep to authenticated, service_role;

-- Acknowledge, move through the lifecycle, add a note, resolve (a root cause is required to resolve).
create function public.monitor_update_incident(p_id uuid, p_status text, p_note text default null, p_root_cause text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select p.company_id into cid from public.monitor_incidents i join public.monitor_projects p on p.id = i.project_id where i.id = p_id;
  if cid is null or not public.is_staff(cid) then raise exception 'not allowed'; end if;
  if p_status not in ('acknowledged','investigating','fixing','monitoring','resolved') then raise exception 'bad status'; end if;
  if p_status = 'resolved' and char_length(coalesce(trim(p_root_cause), '')) < 10 then raise exception 'A root cause of at least 10 characters is needed to resolve.'; end if;
  update public.monitor_incidents set status = p_status,
    acknowledged_at = coalesce(acknowledged_at, now()), acknowledged_by = coalesce(acknowledged_by, auth.uid()),
    resolved_at = case when p_status = 'resolved' then now() else null end,
    root_cause = case when p_status = 'resolved' then trim(p_root_cause) else root_cause end
  where id = p_id;
  if p_note is not null and char_length(trim(p_note)) > 0 then insert into public.monitor_notes (incident_id, author_id, body) values (p_id, auth.uid(), left(trim(p_note), 2000)); end if;
  perform public.log_event('monitor.incident.' || p_status, 'monitor_incident', p_id::text, cid, '{}');
end $$;
revoke all on function public.monitor_update_incident from public, anon;
grant execute on function public.monitor_update_incident to authenticated;
