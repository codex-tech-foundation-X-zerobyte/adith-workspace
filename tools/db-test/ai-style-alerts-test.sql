\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set B 'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb'
\set S '11111111-1111-4111-8111-111111111111'
\set HQ '33333333-3333-4333-8333-333333333333'
\set H '88888888-8888-4888-8888-888888888881'
\set JA 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001'
\set JB 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'
insert into auth.users (id,email) values (:'S','staff@x.test'),(:'HQ','hq@x.test'),(:'H','hr@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A'),(:'B','99999999-9999-4999-8999-999999999999','co-b','Company B') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'S',:'A','member'),(:'H',:'A','member') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'HQ',null,'group_admin') on conflict do nothing;
insert into public.api_tokens (user_id, name, token_hash, prefix, scope, expires_at) values
 (:'S','staff rw', repeat('1',64),'adith_s','read_write', now()+interval '30 days'),
 (:'HQ','hq rw',   repeat('4',64),'adith_q','read_write', now()+interval '30 days') on conflict do nothing;
\set TS '\'1111111111111111111111111111111111111111111111111111111111111111\''
\echo === defaults
select 'style default' t, value from public.ai_settings where key = 'style';
select 'escalation default' t, value from public.ai_settings where key = 'escalation';
select 'alerts default' t, value from public.ai_settings where key = 'alerts';
\echo === only HQ may change; shapes checked
set role authenticated; set request.jwt.claim.sub = :'S';
select 'staff changes style (expect error)' t; select public.ai_set_setting('style', '{"tone":"friendly","length":"brief","note":""}');
set request.jwt.claim.sub = :'HQ';
select public.ai_set_setting('style', '{"tone":"friendly","length":"brief","note":"Address people by first name."}');
select 'bad tone (expect error)' t; select public.ai_set_setting('style', '{"tone":"rude","length":"brief","note":""}');
select 'note too long (expect error)' t; select public.ai_set_setting('style', jsonb_build_object('tone','friendly','length','brief','note', repeat('x', 301)));
select 'limit too low (expect error)' t; select public.ai_set_setting('escalation', '{"confirm_tools":[],"max_changes_per_hour":2}');
select 'limit fractional (expect error)' t; select public.ai_set_setting('escalation', '{"confirm_tools":[],"max_changes_per_hour":10.5}');
select 'unknown tool in rules (expect error)' t; select public.ai_set_setting('escalation', '{"confirm_tools":["drop_everything"],"max_changes_per_hour":20}');
select public.ai_set_setting('escalation', '{"confirm_tools":["add_task"],"max_changes_per_hour":5}');
select 'bad alerts shape (expect error)' t; select public.ai_set_setting('alerts', '{"refused":"yes"}');
select 'unknown key (expect error)' t; select public.ai_set_setting('whatever', '1');
reset role;
\echo === the policy the tool server reads
set role anon;
select 'policy: style, rules, 0 changes so far' t, public.mcp_policy(:TS)->'style'->>'tone' tone, public.mcp_policy(:TS)->'confirm_tools' tools, public.mcp_policy(:TS)->>'max_changes_per_hour' lim, public.mcp_policy(:TS)->>'changes_last_hour' done;
select 'bad token (expect error)' t; select public.mcp_policy(repeat('9', 64));
reset role;
insert into public.ai_audit_log (actor_id, tool, result) select :'S', 'add_task', 'ok' from generate_series(1, 5);
insert into public.ai_audit_log (actor_id, tool, result) values (:'S', 'list_projects', 'ok'), (:'S', 'add_task', 'denied');
set role anon;
select 'only successful changes count (expect 5)' t, public.mcp_policy(:TS)->>'changes_last_hour' n;
select public.mcp_limit_hit(:TS, 'add_task');
select public.mcp_limit_hit(:TS, 'add_task');
reset role;
\echo === alerts
select 'limit hit twice: one alert, count 2' t, count(*), max(count) from public.ai_alerts where kind = 'limit_hit';
select 'a denied audit row' t, count(*) from public.ai_audit_log where result = 'denied';
set role anon; select public.mcp_audit(:TS, 'set_task_status', 'denied'); select public.mcp_audit(:TS, 'set_task_status', 'error'); reset role;
select 'refused alert raised; error alert not (errors are off by default)' t, kind, count from public.ai_alerts order by kind;
update public.ai_settings set value = '{"refused":false,"limit_hit":true,"errors":true}' where key = 'alerts';
set role anon; select public.mcp_audit(:TS, 'set_task_status', 'denied'); select public.mcp_audit(:TS, 'set_task_status', 'error'); reset role;
select 'refused alerts now off, error alert on' t, kind, count from public.ai_alerts order by kind;
\echo === who reads and clears alerts
set role authenticated; set request.jwt.claim.sub = :'S';
select 'staff sees no alerts (expect 0)' t, count(*) from public.ai_alerts;
select 'staff clearing (expect error)' t; select public.ai_alerts_mark_read();
set request.jwt.claim.sub = :'HQ';
select 'HQ sees alerts' t, count(*) from public.ai_alerts;
select 'HQ unread' t, count(*) from public.ai_alerts where read_at is null;
select public.ai_alerts_mark_read();
select 'after clearing, unread (expect 0)' t, count(*) from public.ai_alerts where read_at is null;
select 'HQ cannot edit alert rows directly (expect error)' t; update public.ai_alerts set count = 0;
reset role;
set role authenticated; set request.jwt.claim.sub = :'S';
select 'browser cannot raise alerts (expect error)' t; select public.ai_raise_alert('refused', null, 'x', 'x');
select 'browser cannot read the style function (expect error)' t; select public.ai_style();
reset role;
set role service_role; select 'server reads style' t, public.ai_style()->>'tone'; reset role;
