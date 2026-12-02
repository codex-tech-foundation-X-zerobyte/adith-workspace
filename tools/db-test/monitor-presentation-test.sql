\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
insert into public.monitor_projects (id, company_id, name, interval_minutes, error_threshold) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', :'A', 'Portal', 5, 3);
\echo === MONITOR
set role service_role;
select 'ingest heartbeat' t, public.monitor_ingest('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[{"type":"heartbeat","latency_ms":120}]');
select 'ingest 3 same errors' t, public.monitor_ingest('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[{"type":"error","message":"boom","fingerprint":"fp1"},{"type":"error","message":"boom","fingerprint":"fp1"},{"type":"error","message":"boom","fingerprint":"fp1"}]');
select 'ingest fatal' t, public.monitor_ingest('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[{"type":"error","message":"out of memory","fingerprint":"fp2","fatal":true}]');
select 'repeat of open fatal does not duplicate' t, public.monitor_ingest('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[{"type":"error","message":"out of memory","fingerprint":"fp2","fatal":true}]');
reset role;
select title, severity, status, source from public.monitor_incidents order by severity;
select 'hourly' t, events, errors, heartbeats, latency_sum from public.monitor_hourly;
-- HQ acknowledges and resolves
set role authenticated; set request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
select 'acknowledge' t; select public.monitor_update_incident(id, 'acknowledged', 'looking') from public.monitor_incidents where severity='critical';
select 'resolve without root cause (expect error)' t; select public.monitor_update_incident(id, 'resolved') from public.monitor_incidents where severity='critical';
select 'resolve with root cause' t; select public.monitor_update_incident(id, 'resolved', null, 'Image upload used too much memory') from public.monitor_incidents where severity='critical';
reset role;
select 'after update' t, status, root_cause is not null as has_cause, acknowledged_at is not null as acked from public.monitor_incidents where severity='critical';
select 'notes' t, count(*) from public.monitor_notes;
-- client cannot update
set role authenticated; set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select 'client updates incident (expect error)' t; select public.monitor_update_incident(id, 'acknowledged') from public.monitor_incidents where severity='high';
select 'client reads projects (expect 0)' t, count(*) from public.monitor_projects;
reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select 'staff reads projects (expect 1)' t, count(*) from public.monitor_projects;
select 'staff reads key hash (expect error)' t; select token_hash from public.monitor_keys;
reset role;
-- sweep: silence + escalation
update public.monitor_projects set last_seen_at = now() - interval '1 hour';
update public.monitor_incidents set opened_at = now() - interval '40 minutes' where severity='high';
set role authenticated; set request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
select 'sweep (HQ)' t, public.monitor_sweep();
reset role;
select 'incidents after sweep' t, title, status, escalation_level from public.monitor_incidents order by opened_at;
set role authenticated; set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select 'sweep by non-HQ does nothing' t, public.monitor_sweep();
reset role;
\echo === PRESENTATION
set role authenticated; set request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
insert into public.presentation_sessions (title, presenter_id) values ('Board review', '33333333-3333-4333-8333-333333333333') returning id \gset
select 'HQ started session' t, :'id' is not null;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select 'staff sees group session (expect 1)' t, count(*) from public.presentation_sessions;
update public.presentation_sessions set status='ended';
select 'staff cannot drive (expect still live)' t, status from public.presentation_sessions;
insert into public.presentation_sessions (title, presenter_id) values ('Sneaky', '11111111-1111-4111-8111-111111111111');
set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select 'client sees nothing (expect 0)' t, count(*) from public.presentation_sessions;
set request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
update public.presentation_sessions set state='{"tab":"console","n":0,"slides":[],"url":"","lines":["hi"]}', state_version=1;
select 'presenter drives' t, state_version from public.presentation_sessions;
