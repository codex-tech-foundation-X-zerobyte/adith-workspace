-- Super dashboard, part 1 (data layer). Builds on 0021 (monitor) and 0040 (uptime probes); nothing there is changed except new columns.
-- Projects report five new kinds of event through the same key: revenue, visitor, signup, security, infra.
-- Only amounts and counts are stored: never customer names, emails, card details or secrets. Money is stored in kobo (naira x 100).
-- Days are Africa/Lagos days. Raw feeds are pruned (security feed 90 days, top pages 60 days); daily rollups are kept.

alter table public.monitor_projects
  add column ssl_expires_at timestamptz,
  add column ssl_checked_at timestamptz,
  add column domain_expires_at date;

-- One row per project per Lagos day: the rollup every dashboard chart reads.
create table public.monitor_daily (
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  day date not null,
  revenue_kobo bigint not null default 0 check (revenue_kobo >= 0), revenue_txn int not null default 0,
  refund_kobo bigint not null default 0 check (refund_kobo >= 0), refund_txn int not null default 0,
  subs_new int not null default 0, subs_churned int not null default 0, subs_active int,
  visits int not null default 0, unique_visitors int not null default 0, signups int not null default 0, paying_new int not null default 0, active_users int,
  failed_logins int not null default 0, rate_limited int not null default 0, bot_hits int not null default 0,
  primary key (project_id, day)
);
create table public.monitor_top (
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('page','source')),
  name text not null check (char_length(name) between 1 and 100),
  hits int not null default 0,
  primary key (project_id, day, kind, name)
);
create table public.monitor_security (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('failed_login','rate_limit','bot','admin_action','key_use','other')),
  count int not null default 1 check (count between 1 and 1000000),
  note text check (note is null or char_length(note) <= 200)
);
create index monitor_security_recent on public.monitor_security (project_id, at desc);
-- the latest infrastructure snapshot a project reported
create table public.monitor_infra (
  project_id uuid primary key references public.monitor_projects(id) on delete cascade,
  updated_at timestamptz not null default now(),
  db_bytes bigint, db_limit_bytes bigint, storage_bytes bigint, storage_limit_bytes bigint, bandwidth_bytes bigint, bandwidth_limit_bytes bigint,
  jobs jsonb not null default '[]', deps jsonb not null default '[]'
);

-- event ids already seen, so a retried event (a network hiccup, an SDK resend) is counted once. Kept 3 days.
create table public.monitor_seen (
  project_id uuid not null references public.monitor_projects(id) on delete cascade,
  event_id text not null check (char_length(event_id) between 1 and 64),
  seen_at timestamptz not null default now(),
  primary key (project_id, event_id)
);
create index monitor_seen_age on public.monitor_seen (seen_at);
alter table public.monitor_seen enable row level security;
revoke all on public.monitor_seen from anon, authenticated;

alter table public.monitor_daily enable row level security;
alter table public.monitor_top enable row level security;
alter table public.monitor_security enable row level security;
alter table public.monitor_infra enable row level security;
create policy md_read on public.monitor_daily for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
create policy mt_read on public.monitor_top for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
create policy ms_read on public.monitor_security for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
create policy mi2_read on public.monitor_infra for select to authenticated using (exists (select 1 from public.monitor_projects p where p.id = project_id and public.is_staff(p.company_id)));
revoke all on public.monitor_daily, public.monitor_top, public.monitor_security, public.monitor_infra from anon;
revoke insert, update, delete on public.monitor_daily, public.monitor_top, public.monitor_security, public.monitor_infra from authenticated;

create function public.lagos_day(p_at timestamptz default now()) returns date language sql immutable parallel safe set search_path = '' as $$
  select (p_at at time zone 'Africa/Lagos')::date;
$$;
grant execute on function public.lagos_day to authenticated, service_role;

-- Strict, forgiving ingest for the new event types. Called only by the monitor-ingest function (service role).
-- An event that fails validation is skipped, never half-recorded; the return value is how many were accepted.
create function public.monitor_ingest_metrics(p_project uuid, p_events jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb; n int := 0; d date := public.lagos_day(); typ text;
  amt numeric; v numeric; u numeric; au numeric; c numeric; k text; pg text; src text; note text; j jsonb; x jsonb; tops int;
begin
  perform 1 from public.monitor_projects where id = p_project and not paused;
  if not found then return 0; end if;
  if jsonb_typeof(p_events) <> 'array' then return 0; end if;
  insert into public.monitor_daily (project_id, day) values (p_project, d) on conflict do nothing;
  for e in select * from jsonb_array_elements(p_events) limit 50 loop
    continue when jsonb_typeof(e) <> 'object';
    typ := e->>'type';
    -- an event that carries an id is counted once, however many times it is sent
    if e ? 'id' then
      continue when jsonb_typeof(e->'id') <> 'string' or char_length(e->>'id') not between 1 and 64;
      insert into public.monitor_seen (project_id, event_id) values (p_project, e->>'id') on conflict do nothing;
      continue when not found;
    end if;
    if typ = 'revenue' then
      -- amount_kobo: whole kobo, 0 to ten billion naira. refund: true for money returned. new_subscriber / churned: subscription changes. active_subscribers: current count.
      amt := case when jsonb_typeof(e->'amount_kobo') = 'number' then (e->>'amount_kobo')::numeric else null end;
      au := case when jsonb_typeof(e->'active_subscribers') = 'number' then (e->>'active_subscribers')::numeric else null end;
      continue when (amt is not null and (amt < 0 or amt > 1000000000000 or amt <> trunc(amt)))
        or (au is not null and (au < 0 or au > 10000000 or au <> trunc(au)))
        or (amt is null and au is null and coalesce(e->>'new_subscriber','') <> 'true' and coalesce(e->>'churned','') <> 'true');
      update public.monitor_daily set
        revenue_kobo = revenue_kobo + case when amt > 0 and coalesce(e->>'refund','') <> 'true' then amt::bigint else 0 end,
        revenue_txn = revenue_txn + case when amt > 0 and coalesce(e->>'refund','') <> 'true' then 1 else 0 end,
        refund_kobo = refund_kobo + case when amt > 0 and e->>'refund' = 'true' then amt::bigint else 0 end,
        refund_txn = refund_txn + case when amt > 0 and e->>'refund' = 'true' then 1 else 0 end,
        subs_new = subs_new + case when e->>'new_subscriber' = 'true' then 1 else 0 end,
        subs_churned = subs_churned + case when e->>'churned' = 'true' then 1 else 0 end,
        subs_active = coalesce(au::int, subs_active)
      where project_id = p_project and day = d;
      n := n + 1;
    elsif typ = 'visitor' then
      -- visits and unique are counts SINCE THE LAST REPORT (they are added up); active_users is a current figure.
      v := case when e ? 'visits' then (case when jsonb_typeof(e->'visits') = 'number' then (e->>'visits')::numeric else -1 end) else 1 end;
      u := case when e ? 'unique' then (case when jsonb_typeof(e->'unique') = 'number' then (e->>'unique')::numeric else -1 end) else 0 end;
      au := case when jsonb_typeof(e->'active_users') = 'number' then (e->>'active_users')::numeric else null end;
      continue when v < 0 or v > 1000000 or v <> trunc(v) or u < 0 or u > 1000000 or u <> trunc(u) or (au is not null and (au < 0 or au > 10000000 or au <> trunc(au)));
      update public.monitor_daily set visits = visits + v::int, unique_visitors = unique_visitors + u::int, active_users = coalesce(au::int, active_users) where project_id = p_project and day = d;
      -- top pages and sources: paths only (no query string), identifiers masked, at most 50 names per kind per day
      pg := nullif(left(regexp_replace(regexp_replace(regexp_replace(coalesce(e->>'page', ''), '[?#].*$', ''), '[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}', ':id', 'g'), '[0-9a-fA-F]{16,}|[0-9]{5,}', ':id', 'g'), 100), '');
      if pg is not null and pg ~ '^/' then
        select count(*) into tops from public.monitor_top where project_id = p_project and day = d and kind = 'page';
        if tops >= 50 and not exists (select 1 from public.monitor_top where project_id = p_project and day = d and kind = 'page' and name = pg) then pg := '/other'; end if;
        insert into public.monitor_top as t (project_id, day, kind, name, hits) values (p_project, d, 'page', pg, v::int) on conflict (project_id, day, kind, name) do update set hits = t.hits + excluded.hits;
      end if;
      src := lower(coalesce(e->>'source', ''));
      if src ~ '^[a-z0-9.-]{1,80}$' then
        select count(*) into tops from public.monitor_top where project_id = p_project and day = d and kind = 'source';
        if tops >= 50 and not exists (select 1 from public.monitor_top where project_id = p_project and day = d and kind = 'source' and name = src) then src := 'other'; end if;
        insert into public.monitor_top as t (project_id, day, kind, name, hits) values (p_project, d, 'source', src, v::int) on conflict (project_id, day, kind, name) do update set hits = t.hits + excluded.hits;
      end if;
      n := n + 1;
    elsif typ = 'signup' then
      c := case when e ? 'count' then (case when jsonb_typeof(e->'count') = 'number' then (e->>'count')::numeric else -1 end) else 1 end;
      continue when c < 1 or c > 10000 or c <> trunc(c);
      update public.monitor_daily set signups = signups + c::int, paying_new = paying_new + case when e->>'paying' = 'true' then c::int else 0 end where project_id = p_project and day = d;
      n := n + 1;
    elsif typ = 'security' then
      k := e->>'kind';
      c := case when e ? 'count' then (case when jsonb_typeof(e->'count') = 'number' then (e->>'count')::numeric else -1 end) else 1 end;
      continue when k is null or k not in ('failed_login','rate_limit','bot','admin_action','key_use','other') or c < 1 or c > 1000000 or c <> trunc(c);
      note := nullif(left(coalesce(e->>'note', ''), 200), '');
      insert into public.monitor_security (project_id, kind, count, note) values (p_project, k, c::int, note);
      update public.monitor_daily set
        failed_logins = failed_logins + case when k = 'failed_login' then c::int else 0 end,
        rate_limited = rate_limited + case when k = 'rate_limit' then c::int else 0 end,
        bot_hits = bot_hits + case when k = 'bot' then c::int else 0 end
      where project_id = p_project and day = d;
      n := n + 1;
    elsif typ = 'infra' then
      -- sizes in bytes; a limit left out means "no limit reported". jobs: [{name, ok, last_ok}], deps: [{name, version, latest}]
      declare f text; vals bigint[] := '{}'; bad boolean := false; fields text[] := array['db_bytes','db_limit_bytes','storage_bytes','storage_limit_bytes','bandwidth_bytes','bandwidth_limit_bytes'];
      begin
        foreach f in array fields loop
          if e ? f and jsonb_typeof(e->f) = 'number' then
            if (e->>f)::numeric < 0 or (e->>f)::numeric > 1000000000000000 or (e->>f)::numeric <> trunc((e->>f)::numeric) then bad := true; end if;
            vals := vals || (e->>f)::bigint;
          elsif e ? f and jsonb_typeof(e->f) <> 'null' then bad := true; vals := vals || null::bigint;
          else vals := vals || null::bigint; end if;
        end loop;
        continue when bad;
        j := '[]'::jsonb;
        if jsonb_typeof(e->'jobs') = 'array' then
          for x in select * from jsonb_array_elements(e->'jobs') limit 20 loop
            if jsonb_typeof(x) = 'object' and char_length(coalesce(x->>'name', '')) between 1 and 60 then
              j := j || jsonb_build_array(jsonb_build_object('name', x->>'name', 'ok', coalesce(x->>'ok', 'false') = 'true',
                'last_ok', case when (x->>'last_ok') ~ '^\d{4}-\d{2}-\d{2}T' then x->>'last_ok' else null end));
            end if;
          end loop;
        end if;
        declare dd jsonb := '[]'::jsonb; begin
          if jsonb_typeof(e->'deps') = 'array' then
            for x in select * from jsonb_array_elements(e->'deps') limit 40 loop
              if jsonb_typeof(x) = 'object' and char_length(coalesce(x->>'name', '')) between 1 and 60 then
                dd := dd || jsonb_build_array(jsonb_build_object('name', x->>'name', 'version', left(coalesce(x->>'version', ''), 30), 'latest', left(coalesce(x->>'latest', ''), 30)));
              end if;
            end loop;
          end if;
          insert into public.monitor_infra as i (project_id, updated_at, db_bytes, db_limit_bytes, storage_bytes, storage_limit_bytes, bandwidth_bytes, bandwidth_limit_bytes, jobs, deps)
          values (p_project, now(), vals[1], vals[2], vals[3], vals[4], vals[5], vals[6], j, dd)
          on conflict (project_id) do update set updated_at = now(), db_bytes = excluded.db_bytes, db_limit_bytes = excluded.db_limit_bytes, storage_bytes = excluded.storage_bytes,
            storage_limit_bytes = excluded.storage_limit_bytes, bandwidth_bytes = excluded.bandwidth_bytes, bandwidth_limit_bytes = excluded.bandwidth_limit_bytes, jobs = excluded.jobs, deps = excluded.deps;
        end;
        n := n + 1;
      end;
    end if;
  end loop;
  -- retention
  delete from public.monitor_seen where project_id = p_project and seen_at < now() - interval '3 days';
  delete from public.monitor_security where project_id = p_project and at < now() - interval '90 days';
  delete from public.monitor_top where project_id = p_project and day < d - 60;
  delete from public.monitor_daily where project_id = p_project and day < d - 800;
  return n;
end $$;
revoke all on function public.monitor_ingest_metrics from public, anon, authenticated;
grant execute on function public.monitor_ingest_metrics to service_role;

-- Admin-entered dates (the domain's renewal date cannot be read reliably from outside). Company admins and HQ only.
create function public.monitor_set_expiry(p_project uuid, p_domain date) returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select company_id into cid from public.monitor_projects where id = p_project;
  if cid is null or not public.is_company_admin(cid) then raise exception 'not allowed'; end if;
  if p_domain is not null and (p_domain < current_date - 3650 or p_domain > current_date + 3650) then raise exception 'That date is not realistic.'; end if;
  update public.monitor_projects set domain_expires_at = p_domain where id = p_project;
  perform public.log_event('monitor.domain_expiry', 'monitor_project', p_project::text, cid, '{}');
end $$;
revoke all on function public.monitor_set_expiry from public, anon;
grant execute on function public.monitor_set_expiry to authenticated;

-- The probe stores the certificate's end date it saw (service role only).
create function public.monitor_record_ssl(p_project uuid, p_expires timestamptz) returns void language sql security definer set search_path = '' as $$
  update public.monitor_projects set ssl_expires_at = p_expires, ssl_checked_at = now() where id = p_project and url is not null;
$$;
revoke all on function public.monitor_record_ssl from public, anon, authenticated;
grant execute on function public.monitor_record_ssl to service_role;

-- ---------- reading: these run as the signed-in person, so row security decides what they can see ----------

-- Numbers behind the project page header. null when the project is not visible to the caller.
create function public.monitor_project_summary(p_project uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare r jsonb;
begin
  perform 1 from public.monitor_projects where id = p_project;
  if not found then return null; end if;
  select jsonb_build_object(
    'checks_24h', count(*) filter (where checked_at > now() - interval '24 hours'),
    'up_24h', (count(*) filter (where ok and checked_at > now() - interval '24 hours'))::float / nullif(count(*) filter (where checked_at > now() - interval '24 hours'), 0),
    'up_7d', (count(*) filter (where ok and checked_at > now() - interval '7 days'))::float / nullif(count(*) filter (where checked_at > now() - interval '7 days'), 0),
    'up_30d', (count(*) filter (where ok and checked_at > now() - interval '30 days'))::float / nullif(count(*) filter (where checked_at > now() - interval '30 days'), 0),
    'avg_ms', round(avg(latency_ms) filter (where ok and checked_at > now() - interval '24 hours')),
    'p95_ms', round((percentile_cont(0.95) within group (order by latency_ms) filter (where ok and checked_at > now() - interval '24 hours'))::numeric),
    'avg_prev_ms', round(avg(latency_ms) filter (where ok and checked_at <= now() - interval '24 hours' and checked_at > now() - interval '48 hours'))
  ) into r from public.monitor_checks where project_id = p_project and checked_at > now() - interval '30 days';
  -- minutes the site was down in the last 30 days, from the incidents the checks opened
  r := r || jsonb_build_object('downtime_min_30d', coalesce((
    select round(sum(extract(epoch from (coalesce(resolved_at, now()) - greatest(opened_at, now() - interval '30 days'))) / 60))
    from public.monitor_incidents where project_id = p_project and source = 'probe' and coalesce(resolved_at, now()) > now() - interval '30 days'), 0));
  return r;
end $$;

-- Response time over time. bucket_hours: 1, 6 or 24. Up to 31 days.
create function public.monitor_pulse(p_project uuid, p_hours int, p_bucket_hours int default 1)
returns table (bucket timestamptz, avg_ms int, p95_ms int, max_ms int, ok_n int, failed_n int)
language sql stable set search_path = '' as $$
  select b, round(avg(latency_ms) filter (where ok))::int, round((percentile_cont(0.95) within group (order by latency_ms) filter (where ok))::numeric)::int,
    max(latency_ms) filter (where ok), (count(*) filter (where ok))::int, (count(*) filter (where not ok))::int
  from (select case when p_bucket_hours = 1 then date_trunc('hour', checked_at) else date_bin(make_interval(hours => p_bucket_hours), checked_at, timestamptz '2000-01-01 00:00+00') end as b, ok, latency_ms
        from public.monitor_checks
        where project_id = p_project and checked_at > now() - make_interval(hours => least(greatest(p_hours, 1), 744)) and p_bucket_hours in (1, 6, 24)) q
  group by b order by b;
$$;

-- One entry per Lagos day: checks passed and failed (the history bars).
create function public.monitor_status_days(p_project uuid, p_days int default 30)
returns table (day date, ok_n int, failed_n int) language sql stable set search_path = '' as $$
  select public.lagos_day(checked_at), (count(*) filter (where ok))::int, (count(*) filter (where not ok))::int
  from public.monitor_checks where project_id = p_project and checked_at > now() - make_interval(days => least(greatest(p_days, 1), 90) + 1)
  group by 1 order by 1;
$$;

-- Everything that needs a person's attention right now, worst first. Telegram alerts (next migration) reuse this.
create function public.monitor_signals()
returns table (project_id uuid, kind text, severity text, detail text, sort int)
language sql stable set search_path = '' as $$
  with p as (select id, name, ssl_expires_at, domain_expires_at from public.monitor_projects where not paused),
  today as (select public.lagos_day() d),
  hr as (select m.project_id, m.errors cur,
      (select coalesce(avg(h.errors), 0) from public.monitor_hourly h where h.project_id = m.project_id and h.hour < date_trunc('hour', now()) and h.hour >= now() - interval '25 hours') prev
    from public.monitor_hourly m where m.hour = date_trunc('hour', now())),
  rev as (select d.project_id,
      sum(d.revenue_kobo) filter (where d.day = (select d from today) - 1) y,
      avg(d.revenue_kobo) filter (where d.day between (select d from today) - 8 and (select d from today) - 2) base
    from public.monitor_daily d where d.day >= (select d from today) - 8 group by d.project_id),
  atk as (select d.project_id,
      sum(d.failed_logins + d.rate_limited + d.bot_hits) filter (where d.day = (select d from today)) cur,
      avg(d.failed_logins + d.rate_limited + d.bot_hits) filter (where d.day between (select d from today) - 7 and (select d from today) - 1) prev
    from public.monitor_daily d where d.day >= (select d from today) - 7 group by d.project_id)
  select * from (
    select i.project_id, 'down', 'critical', i.title, 100 from public.monitor_incidents i join p on p.id = i.project_id where i.source in ('probe','silence') and i.status <> 'resolved'
    union all select hr.project_id, 'error_spike', 'high', 'Errors jumped to ' || hr.cur || ' in the last hour (usually about ' || round(hr.prev::numeric, 1) || ' an hour).', 80
      from hr join p on p.id = hr.project_id where hr.cur >= 5 and hr.cur >= 5 * greatest(hr.prev, 1)
    union all select rev.project_id, 'revenue_drop', 'high', 'Yesterday''s revenue was under half of the week before.', 70
      from rev join p on p.id = rev.project_id where rev.base >= 100000 and coalesce(rev.y, 0) < rev.base * 0.5
    union all select atk.project_id, 'attack_spike', 'high', atk.cur || ' failed logins, blocks and bot hits today (usually about ' || round(atk.prev::numeric) || ' a day).', 75
      from atk join p on p.id = atk.project_id where atk.cur >= 20 and atk.cur >= 5 * greatest(coalesce(atk.prev, 0), 1)
    union all select p.id, 'ssl_expiry', case when p.ssl_expires_at < now() + interval '3 days' then 'critical' else 'medium' end,
      case when p.ssl_expires_at < now() then 'The SSL certificate has expired.' else 'The SSL certificate expires in ' || greatest(ceil(extract(epoch from (p.ssl_expires_at - now())) / 86400), 0)::int || ' days.' end,
      case when p.ssl_expires_at < now() + interval '3 days' then 90 else 50 end from p where p.ssl_expires_at < now() + interval '14 days'
    union all select p.id, 'domain_expiry', case when p.domain_expires_at < current_date + 7 then 'critical' else 'medium' end,
      case when p.domain_expires_at < current_date then 'The domain has expired.' else 'The domain renews in ' || (p.domain_expires_at - current_date) || ' days.' end,
      case when p.domain_expires_at < current_date + 7 then 90 else 45 end from p where p.domain_expires_at < current_date + 30
    union all select f.project_id, 'infra_limit', case when f.ratio >= 0.95 then 'critical' else 'medium' end,
      f.what || ' is at ' || round(f.ratio * 100) || '% of its limit.', case when f.ratio >= 0.95 then 85 else 40 end
      from (select i.project_id, 'Database' what, i.db_bytes::numeric / nullif(i.db_limit_bytes, 0) ratio from public.monitor_infra i
            union all select i.project_id, 'Storage', i.storage_bytes::numeric / nullif(i.storage_limit_bytes, 0) from public.monitor_infra i
            union all select i.project_id, 'Bandwidth', i.bandwidth_bytes::numeric / nullif(i.bandwidth_limit_bytes, 0) from public.monitor_infra i) f
      join p on p.id = f.project_id where f.ratio >= 0.8
    union all select i.project_id, 'job_failed', 'high', 'Scheduled job "' || (j->>'name') || '" is failing.', 60
      from public.monitor_infra i join p on p.id = i.project_id, jsonb_array_elements(i.jobs) j where j->>'ok' = 'false'
  ) s (project_id, kind, severity, detail, sort) order by sort desc;
$$;

revoke all on function public.monitor_project_summary, public.monitor_pulse, public.monitor_status_days, public.monitor_signals from public, anon;
grant execute on function public.monitor_project_summary, public.monitor_pulse, public.monitor_status_days, public.monitor_signals to authenticated, service_role;
