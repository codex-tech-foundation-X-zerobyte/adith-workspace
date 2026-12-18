\set ON_ERROR_STOP off
-- Uptime probes (migration 0035). Run after run-migrations.sh. Each line says what is expected.
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999', 'G') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '99999999-9999-4999-8999-999999999999', 'probe-co', 'Probe Co') on conflict do nothing;
insert into public.monitor_projects (id, company_id, name, interval_minutes, url) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Main site', 5, 'https://example.com');
insert into public.monitor_projects (id, company_id, name, interval_minutes) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Heartbeat app', 5);
\echo === bad address rejected by the database (expect error)
insert into public.monitor_projects (company_id, name, url) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Plain http', 'http://example.com');
set role service_role;
select 'due: only the project with an address (expect 1)' t, count(*) from public.monitor_due(false);
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', true, 200, 140, null);
select 'not due right after a check (expect 0)' t, count(*) from public.monitor_due(false);
select 'forced check is due (expect 1)' t, count(*) from public.monitor_due(true);
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', false, 503, null, 'The site answered 503.');
reset role;
select 'one failure: no incident yet (expect 0)' t, count(*) from public.monitor_incidents where source = 'probe';
set role service_role;
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', false, null, null, 'No answer within 10 seconds.');
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', false, null, null, 'No answer within 10 seconds.');
reset role;
select 'two failures: one critical incident, not duplicated (expect 1)' t, count(*), min(severity) from public.monitor_incidents where source = 'probe' and status <> 'resolved';
set role service_role;
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', true, 200, 160, null);
reset role;
select 'recovered: incident resolved (expect resolved)' t, status, root_cause from public.monitor_incidents where source = 'probe';
select 'hourly: 2 heartbeats, 3 errors' t, heartbeats, errors, latency_n from public.monitor_hourly where project_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
\echo === paused or address-less projects are ignored (expect 0 rows added)
update public.monitor_projects set paused = true where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
set role service_role;
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', true, 200, 100, null);
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', true, 200, 100, null);
reset role;
select 'checks stored (expect 5)' t, count(*) from public.monitor_checks;
\echo === the no-signal sweep leaves a probed project alone
update public.monitor_projects set paused = false, last_seen_at = now() - interval '2 hours' where id in ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
select public.monitor_sweep();
select 'silence incidents for the probed project (expect 0)' t, count(*) from public.monitor_incidents where source = 'silence';
\echo === browsers cannot call the probe functions (expect errors)
set role authenticated;
select public.monitor_record_check('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', true, 200, 1, null);
select * from public.monitor_due(true);
insert into public.monitor_checks (project_id, ok) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', true);
reset role;
