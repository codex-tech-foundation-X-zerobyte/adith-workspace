\set ON_ERROR_STOP off
-- Super dashboard data layer (migration 0048). Run after run-migrations.sh. Each line says what is expected; "(expect error)" lines must fail.
\set HQ '77777777-7777-4777-8777-777777777771'
\set CA '77777777-7777-4777-8777-777777777772'
\set CB '77777777-7777-4777-8777-777777777773'
\set P1 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
\set P2 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999998', 'SD Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab1', '99999999-9999-4999-8999-999999999998', 'sd-a', 'SD A'), ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab2', '99999999-9999-4999-8999-999999999998', 'sd-b', 'SD B') on conflict do nothing;
insert into auth.users (id, email) values (:'HQ','hq@sd.test'), (:'CA','a@sd.test'), (:'CB','b@sd.test') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'HQ', null, 'group_owner'), (:'CA', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab1', 'member'), (:'CB', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab2', 'member');
insert into public.monitor_projects (id, company_id, name, interval_minutes, url) values (:'P1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab1', 'App one', 5, 'https://example.com'), (:'P2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab2', 'App two', 5, null);

\echo === revenue, visitors, signups: amounts and counts are added up per Lagos day
set role service_role;
select 'revenue: 3 accepted (expect 3)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"revenue","amount_kobo":250000},{"type":"revenue","amount_kobo":150000,"new_subscriber":true,"active_subscribers":12},{"type":"revenue","amount_kobo":50000,"refund":true}]');
select 'bad revenue skipped: negative, fractional, text, too big, empty (expect 0)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"revenue","amount_kobo":-5},{"type":"revenue","amount_kobo":10.5},{"type":"revenue","amount_kobo":"500"},{"type":"revenue","amount_kobo":99999999999999},{"type":"revenue"}]');
select 'visitors: 2 accepted (expect 2)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"visitor","visits":40,"unique":25,"active_users":9,"page":"/pricing?email=a@b.com#x","source":"Google.com"},{"type":"visitor","visits":10,"unique":5,"page":"/orders/123456789","source":"direct"}]');
select 'bad visitor skipped (expect 0)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"visitor","visits":-1},{"type":"visitor","visits":2000000},{"type":"visitor","visits":"many"},{"type":"visitor","unique":3.5}]');
select 'signups: 2 accepted, 3 bad skipped (expect 2)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"signup","count":4,"paying":true},{"type":"signup"},{"type":"signup","count":0},{"type":"signup","count":-2},{"type":"signup","count":20000}]');
reset role;
select 'daily rollup: revenue 400000, 2 txn, refund 50000, 1 new sub, 12 active, 50 visits, 30 unique, 9 active users, 5 signups, 4 paying' t,
  revenue_kobo, revenue_txn, refund_kobo, subs_new, subs_active, visits, unique_visitors, active_users, signups, paying_new from public.monitor_daily where project_id = :'P1';
select 'top pages: query string and long numbers masked (expect /pricing and /orders/:id)' t, name, hits from public.monitor_top where project_id = :'P1' and kind = 'page' order by name;
select 'top sources: lower-cased (expect direct 10, google.com 40)' t, name, hits from public.monitor_top where project_id = :'P1' and kind = 'source' order by name;

\echo === a retried event with the same id is counted once
set role service_role;
select 'first send (expect 1)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"revenue","id":"evt-1","amount_kobo":100000}]');
select 'same id again (expect 0)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"revenue","id":"evt-1","amount_kobo":100000}]');
select 'bad ids skipped (expect 0)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"revenue","id":5,"amount_kobo":1},{"type":"revenue","id":"","amount_kobo":1}]');
reset role;
select 'revenue now 500000 over 3 txn (the retry added nothing)' t, revenue_kobo, revenue_txn from public.monitor_daily where project_id = :'P1' and day = public.lagos_day();
select 'seen table is closed to browsers (expect error)' t;
set role authenticated; select * from public.monitor_seen; reset role;

\echo === security events
set role service_role;
select 'security: 3 accepted, 2 bad skipped (expect 3)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"security","kind":"failed_login","count":30,"note":"login form"},{"type":"security","kind":"rate_limit","count":5},{"type":"security","kind":"bot"},{"type":"security","kind":"made_up"},{"type":"security"}]');
reset role;
select 'daily counters (expect 30, 5, 1)' t, failed_logins, rate_limited, bot_hits from public.monitor_daily where project_id = :'P1';
select 'feed rows (expect 3)' t, count(*) from public.monitor_security where project_id = :'P1';

\echo === infra snapshot
set role service_role;
select 'infra accepted (expect 1)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"infra","db_bytes":450000000,"db_limit_bytes":500000000,"storage_bytes":1000,"storage_limit_bytes":1000000,"jobs":[{"name":"nightly backup","ok":false,"last_ok":"2026-12-17T01:00:00Z"},{"name":"digest","ok":true}],"deps":[{"name":"next","version":"15.1.0","latest":"15.2.0"}]}]');
select 'infra with a negative size skipped (expect 0)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"infra","db_bytes":-1}]');
reset role;
select 'snapshot kept the good one (expect 450000000, 2 jobs, 1 dep)' t, db_bytes, jsonb_array_length(jobs), jsonb_array_length(deps) from public.monitor_infra where project_id = :'P1';

\echo === unknown types and shapes are ignored, paused projects record nothing
set role service_role;
select 'unknown type + non-object + not an array (expect 0)' t, public.monitor_ingest_metrics(:'P1', '[{"type":"hack"},5,"x"]') + public.monitor_ingest_metrics(:'P1', '{"type":"revenue"}');
update public.monitor_projects set paused = true where id = :'P2';
select 'paused project (expect 0)' t, public.monitor_ingest_metrics(:'P2', '[{"type":"signup"}]');
update public.monitor_projects set paused = false where id = :'P2';
reset role;
select 'no personal data columns exist (expect 0)' t, count(*) from information_schema.columns where table_schema = 'public' and table_name in ('monitor_daily','monitor_top','monitor_security','monitor_infra') and column_name ~ '(email|name_of|customer|card|phone)';

\echo === signals: attack spike, infra at 90%, failing job, error spike, revenue drop, expiry
update public.monitor_projects set ssl_expires_at = now() + interval '5 days', domain_expires_at = current_date + 20 where id = :'P1';
insert into public.monitor_hourly (project_id, hour, errors) values (:'P1', date_trunc('hour', now()), 40), (:'P1', date_trunc('hour', now()) - interval '1 hour', 2), (:'P1', date_trunc('hour', now()) - interval '2 hours', 2);
insert into public.monitor_daily (project_id, day, revenue_kobo) select :'P1', public.lagos_day() - g, 500000 from generate_series(2, 8) g on conflict (project_id, day) do nothing;
insert into public.monitor_daily (project_id, day, revenue_kobo) values (:'P1', public.lagos_day() - 1, 100000) on conflict do nothing;
set role authenticated; set request.jwt.claim.sub = '77777777-7777-4777-8777-777777777771';
select 'HQ signals (expect attack_spike, domain_expiry, error_spike, infra_limit, job_failed, revenue_drop, ssl_expiry)' t, string_agg(kind, ', ' order by kind) from public.monitor_signals();
select 'infra 90% is medium, not critical (expect medium)' t, severity from public.monitor_signals() where kind = 'infra_limit';
reset role;

\echo === reading: row security decides who sees what
set role authenticated; set request.jwt.claim.sub = '77777777-7777-4777-8777-777777777772';
select 'company A staff: signals only for their project (expect 1 project)' t, count(distinct project_id) from public.monitor_signals();
select 'company A staff reads own daily rows (expect 1+)' t, count(*) > 0 from public.monitor_daily where project_id = :'P1';
select 'company A staff reads other company daily rows (expect 0)' t, count(*) from public.monitor_daily where project_id = :'P2';
select 'summary of own project (expect not null)' t, public.monitor_project_summary(:'P1') is not null;
select 'summary of another company''s project (expect null)' t, public.monitor_project_summary(:'P2') is null;
select 'security feed of another company (expect 0)' t, count(*) from public.monitor_security where project_id = :'P2';
select 'write to rollup directly (expect error)' t; update public.monitor_daily set revenue_kobo = 1 where project_id = :'P1';
select 'insert into security feed directly (expect error)' t; insert into public.monitor_security (project_id, kind) values (:'P1', 'bot');
reset role;
set role anon;
select 'anon reads rollup (expect error)' t; select count(*) from public.monitor_daily;
select 'anon calls signals (expect error)' t; select * from public.monitor_signals();
reset role;
set role authenticated; set request.jwt.claim.sub = '77777777-7777-4777-8777-777777777772';
select 'browser calls ingest (expect error)' t; select public.monitor_ingest_metrics(:'P1', '[{"type":"signup"}]');
select 'browser records ssl (expect error)' t; select public.monitor_record_ssl(:'P1', now());
select 'staff (not admin) sets domain expiry (expect error)' t; select public.monitor_set_expiry(:'P1', current_date + 100);
reset role;

\echo === domain expiry: company admin or HQ only, and realistic
set role authenticated; set request.jwt.claim.sub = '77777777-7777-4777-8777-777777777771';
select 'HQ sets domain expiry' t; select public.monitor_set_expiry(:'P1', current_date + 200);
select 'unrealistic date (expect error)' t; select public.monitor_set_expiry(:'P1', current_date + 99999);
reset role;
select 'domain expiry stored (expect 200)' t, domain_expires_at - current_date from public.monitor_projects where id = :'P1';

\echo === pulse, history bars and summary from checks
insert into public.monitor_checks (project_id, checked_at, ok, status_code, latency_ms) select :'P1', now() - (g || ' minutes')::interval, g % 10 <> 0, 200, 100 + g from generate_series(1, 200) g;
set role authenticated; set request.jwt.claim.sub = '77777777-7777-4777-8777-777777777771';
select 'pulse hourly: 200 minutes of checks fall in 4-5 hourly buckets (expect t)' t, count(*) between 4 and 5 from public.monitor_pulse(:'P1', 6, 1);
select 'pulse 6-hour buckets over 24h (expect 1-5)' t, count(*) between 1 and 5 from public.monitor_pulse(:'P1', 24, 6);
select 'pulse rejects an odd bucket size (expect 0 rows)' t, count(*) from public.monitor_pulse(:'P1', 24, 5);
select 'status days: ok + failed = 200' t, sum(ok_n + failed_n) from public.monitor_status_days(:'P1', 30);
select 'summary: 200 checks, uptime 90%, p95 above average' t, (s->>'checks_24h')::int, round(((s->>'up_24h')::float * 100)::numeric), (s->>'p95_ms')::int > (s->>'avg_ms')::int from (select public.monitor_project_summary(:'P1') s) q;
reset role;
select 'monitor_checks kept to 90 days is unchanged (expect 200)' t, count(*) from public.monitor_checks;
