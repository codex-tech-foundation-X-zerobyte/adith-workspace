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
delete from public.hr_members; insert into public.hr_members (user_id, company_id) values (:'H', :'A');
delete from public.job_applications; delete from public.application_counters; delete from public.recruitment_interviews;
insert into public.job_openings (id, company_id, title, published) values (:'JA', :'A', 'Frontend Developer', true), (:'JB', :'B', 'Sales Lead', true) on conflict do nothing;
-- tokens: hash is the sha256 of a secret in real life; here any 64 hex characters
insert into public.api_tokens (user_id, name, token_hash, prefix, scope, expires_at) values
 (:'S','staff rw', repeat('1',64),'adith_s','read_write', now()+interval '30 days'),
 (:'S','staff ro', repeat('2',64),'adith_r','read',       now()+interval '30 days'),
 (:'H','hr rw',    repeat('3',64),'adith_h','read_write', now()+interval '30 days'),
 (:'HQ','hq rw',   repeat('4',64),'adith_q','read_write', now()+interval '30 days') on conflict do nothing;
\set TS '\'1111111111111111111111111111111111111111111111111111111111111111\''
\set TR '\'2222222222222222222222222222222222222222222222222222222222222222\''
\set TH '\'3333333333333333333333333333333333333333333333333333333333333333\''
\set TQ '\'4444444444444444444444444444444444444444444444444444444444444444\''
set role anon;
\echo === STAFF AS INTERVIEW ASSISTANT
select 'config shows openings' t, jsonb_array_length(public.mcp_recruitment_config(:TS)->'openings') n;
select 'staff lists applications (expect error)' t; select public.mcp_list_applications(:TS);
select 'staff updates status (expect error)' t; select public.mcp_update_application_status(:TS,'ADITH-APP-2026001','shortlisted');
select 'read-only token saves interview (expect error)' t; select public.mcp_save_interview(:TR,'whatsapp','+2348011111111',:'JA','{"full_name":"Ada Obi"}');
select 'bad token (expect error)' t; select public.mcp_recruitment_config(repeat('9',64));
select 'first answers' t, public.mcp_save_interview(:TS,'whatsapp','+2348011111111',:'JA','{"full_name":"Ada Obi","country":"Nigeria"}') -> 'missing_required' m;
select 'merge and correct' t, public.mcp_save_interview(:TS,'whatsapp','+2348011111111',:'JA','{"full_name":"Ada Obiora","email":"ada@x.test","phone":"+2348011111111","motivation":"I love building interfaces"}',null,true) -> 'missing_required' m \gset
reset role;
select id as iv1 from public.recruitment_interviews where contact='+2348011111111' \gset
set role anon;
select 'one live draft only' t, count(*) from public.recruitment_interviews where contact='+2348011111111';
select 'unpublished opening (expect error)' t; select public.mcp_save_interview(:TS,'whatsapp','+2348022222222','bbbbbbbb-bbbb-4bbb-8bbb-ffffffffffff','{}');
\echo === SUBMIT
select 'no consent (expect error)' t; select public.mcp_submit_application(:TS,:'iv1',false);
select public.mcp_submit_application(:TS,:'iv1',true) as sub \gset
select 'reference and verified' t, :'sub'::jsonb->>'reference' ref, :'sub'::jsonb->>'verified' v;
select 'same call again returns same reference, one row' t, public.mcp_submit_application(:TS,:'iv1',true)->>'reference' ref, (select count(*) from public.job_applications) n;
reset role;
select 'stored with source and profile' t, reference, source, profile->>'full_name' nm, interview_id is not null has_iv from public.job_applications;
set role anon;
\echo === MISSING FIELD AND FAILED STORE KEEP A DRAFT
select public.mcp_save_interview(:TS,'whatsapp','+2348033333333',:'JA','{"full_name":"Bad Email","email":"nope","phone":"+2348033333333","country":"Nigeria","motivation":"x"}',null,true) as r2 \gset
reset role;
select id as iv2 from public.recruitment_interviews where contact='+2348033333333' \gset
set role anon;
select 'invalid email (expect error, draft stays)' t; select public.mcp_submit_application(:TS,:'iv2',true);
reset role; select 'draft still draft, no application, ' t, status, application_id is null no_app from public.recruitment_interviews where id = :'iv2'; set role anon;
select public.mcp_save_interview(:TS,'whatsapp','+2348033333333',:'JA','{"email":"fix@x.test"}') as r3 \gset
select 'after fix: reference has no gap (expect 002)' t, public.mcp_submit_application(:TS,:'iv2',true)->>'reference' ref;
\echo === STATUS CHECK
select 'wrong contact (expect error)' t; select public.mcp_check_application_status(:TS,'ADITH-APP-' || extract(year from now())::int || '001','wrong@x.test');
select 'right email' t, public.mcp_check_application_status(:TS,lower('ADITH-APP-' || extract(year from now())::int || '001'),'ADA@x.test')->>'status' st;
select 'right phone digits' t, public.mcp_check_application_status(:TS,'ADITH-APP-' || extract(year from now())::int || '001','2348011111111')->>'status' st;
\echo === HR
\set R1 `echo ADITH-APP-$(date +%Y)001`
select 'hr lists only own company, no email in list' t, jsonb_array_length(public.mcp_list_applications(:TH)) n, public.mcp_list_applications(:TH)::text like '%@%' leaks;
select 'hr reads one application' t, public.mcp_get_application(:TH,:'R1')->>'email' em;
select 'staff reads application (expect error)' t; select public.mcp_get_application(:TS,:'R1');
select 'bad status (expect error)' t; select public.mcp_update_application_status(:TH,:'R1','promoted');
select 'shortlist is direct' t, public.mcp_update_application_status(:TH,:'R1','shortlisted') as r;
select 'accepted needs a person to confirm' t, public.mcp_update_application_status(:TH,:'R1','accepted')->>'needs_confirmation' nc;
reset role; select 'status still shortlisted' t, stage from public.job_applications where reference=:'R1'; set role anon;
select 'accepted after confirmation' t, public.mcp_update_application_status(:TH,:'R1','accepted',true)->>'status' st;
\echo === OTHER COMPANY IS HIDDEN FROM HR OF A
reset role;
insert into public.job_applications (job_id,name,email,consent) values (:'JB','Other Co','o@x.test',true);
select 'trigger gave other company app a reference' t, reference from public.job_applications where email='o@x.test';
set role anon;
select 'hr of A sees only A (expect 2)' t, jsonb_array_length(public.mcp_list_applications(:TH)) n;
select 'hr of A updates B app (expect error)' t; select public.mcp_update_application_status(:TH,(select reference from public.job_applications where email='o@x.test'),'shortlisted');
\echo === CONFIGURATION
select 'hr changes config (expect error)' t; select public.mcp_update_recruitment_config(:TH,'developer','portfolio',true);
select 'bad field (expect error)' t; select public.mcp_update_recruitment_config(:TQ,'developer','password',true);
select 'hq requires portfolio for developers' t, public.mcp_update_recruitment_config(:TQ,'developer','portfolio',true)->'extra_required' x;
select public.mcp_save_interview(:TS,'whatsapp','+2348044444444',:'JA','{"full_name":"Dev One","email":"d@x.test","phone":"+2348044444444","country":"Nigeria","motivation":"m"}') -> 'missing_required' as m4 \gset
select 'developer role now needs portfolio' t, :'m4' m;
select 'sales role does not' t, public.mcp_save_interview(:TS,'whatsapp','+2348055555555',:'JB','{"full_name":"Sales One","email":"s@x.test","phone":"+2348055555555","country":"Nigeria","motivation":"m"}') -> 'missing_required' m;
select 'hq removes the requirement' t, public.mcp_update_recruitment_config(:TQ,'developer','portfolio',false)->'extra_required' x;
\echo === AUTONOMY LEVELS AND SWITCHES
reset role; update public.ai_settings set value='1' where key='autonomy_level'; set role anon;
select 'level 1: reads work' t, jsonb_array_length(public.mcp_recruitment_config(:TS)->'openings') n;
select 'level 1: prepare blocked (expect error)' t; select public.mcp_save_interview(:TS,'whatsapp','+2348066666666',:'JA','{}');
reset role; update public.ai_settings set value='2' where key='autonomy_level'; set role anon;
select 'level 2: prepare works' t, public.mcp_save_interview(:TS,'whatsapp','+2348066666666',:'JA','{"full_name":"L Two"}')->>'status' st;
select 'level 2: execute blocked (expect error)' t; select public.mcp_update_application_status(:TH,:'R1','under_review');
reset role; update public.ai_settings set value='3' where key='autonomy_level'; update public.ai_settings set value = jsonb_set(value,'{list_applications,enabled}','false') where key='tools'; set role anon;
select 'tool switched off (expect error)' t; select public.mcp_list_applications(:TH);
reset role; update public.ai_settings set value = jsonb_set(value,'{list_applications,enabled}','true') where key='tools';
\echo === AUDIT
select 'audit rows with tool, result' t, tool, result, count(*) from public.ai_audit_log group by tool, result order by tool, result;
select 'audit holds no applicant data (expect 0)' t, count(*) from public.ai_audit_log where (to_jsonb(ai_audit_log))::text ~* '(ada|@x.test|obi)';
select 'audit approval recorded for accepted' t, approval, result from public.ai_audit_log where tool='update_application_status' and approval is not null order by id;
\echo === PEOPLE WITHOUT A TOKEN
set role authenticated; set request.jwt.claim.sub = :'S';
select 'staff cannot read audit log (expect 0)' t, count(*) from public.ai_audit_log;
select 'staff cannot read settings (expect 0)' t, count(*) from public.ai_settings;
select 'staff cannot read interviews (expect 0)' t, count(*) from public.recruitment_interviews;
select 'staff cannot change settings (expect error)' t; select public.ai_set_setting('autonomy_level','4');
reset role; set role anon;
select 'anon applicant cannot call the counter (expect error)' t; select public.next_application_reference(2026);
select 'anon web insert cannot choose its reference' t; insert into public.job_applications (job_id,name,email,consent,reference) values (:'JA','Web A','web@x.test',true,'ADITH-APP-1');
select 'anon confirms own reference by email' t;
reset role;
select reference from public.job_applications where email='web@x.test' \gset
select 'web reference was made by the database' t, :'reference' like 'ADITH-APP-%' ok, :'reference' <> 'ADITH-APP-1' not_caller;
set role anon;
reset role;
select id as webid from public.job_applications where email='web@x.test' \gset
set role anon;
select 'right email gets it' t, public.application_reference(:'webid','WEB@x.test') r;
select 'wrong email gets nothing' t, public.application_reference(:'webid','other@x.test') r;
