\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set S '11111111-1111-4111-8111-111111111111'
\set C '22222222-2222-4222-8222-222222222222'
\set HQ '33333333-3333-4333-8333-333333333333'
\set H '88888888-8888-4888-8888-888888888881'
\set W '88888888-8888-4888-8888-888888888882'
insert into auth.users (id,email) values (:'S','staff@x.test'),(:'C','client@x.test'),(:'HQ','hq@x.test'),(:'H','hr@x.test'),(:'W','worker@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'S',:'A','member'),(:'C',:'A','client'),(:'H',:'A','member'),(:'W',:'A','member') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'HQ',null,'group_admin') on conflict do nothing;
insert into public.hr_members (user_id, company_id) values (:'H', :'A');
insert into public.job_openings (id, company_id, title, published) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', :'A', 'Designer', true);
insert into public.job_applications (id, job_id, name, email, consent) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Ada','ada@x.test', true);
set role authenticated;
\echo === LEAVE
set request.jwt.claim.sub = :'C';
select 'client requests leave (expect error)' t; select public.hr_request_leave(:'A','annual',current_date+5,current_date+7);
set request.jwt.claim.sub = :'W';
select 'end before start (expect error)' t; select public.hr_request_leave(:'A','annual',current_date+7,current_date+5);
select 'unknown type (expect error)' t; select public.hr_request_leave(:'A','holiday',current_date+5,current_date+7);
select public.hr_request_leave(:'A','sick',current_date,current_date+2,'rest') as lid \gset
select 'worker sees own leave (expect 1)' t, count(*) from public.hr_leave_requests;
select 'worker decides own leave (expect error)' t; select public.hr_decide_leave(:'lid','approved');
set request.jwt.claim.sub = :'S';
select 'other colleague sees leave (expect 0)' t, count(*) from public.hr_leave_requests;
select 'colleague decides leave (expect error)' t; select public.hr_decide_leave(:'lid','approved');
set request.jwt.claim.sub = :'H';
select 'hr officer sees leave (expect 1)' t, count(*) from public.hr_leave_requests;
select 'refuse without reason (expect error)' t; select public.hr_decide_leave(:'lid','rejected');
select 'bad decision (expect error)' t; select public.hr_decide_leave(:'lid','maybe');
select public.hr_decide_leave(:'lid','approved');
select 'approved' t, status from public.hr_leave_requests where id = :'lid';
select 'decide twice (expect error)' t; select public.hr_decide_leave(:'lid','rejected','changed my mind');
select 'direct update blocked (expect error)' t; update public.hr_leave_requests set status = 'rejected' where id = :'lid';
select 'audit has no note text (expect 0)' t, count(*) from public.audit_log where action like 'hr.leave%' and metadata::text like '%rest%';
set request.jwt.claim.sub = :'W';
select public.hr_cancel_leave(:'lid');
select 'cancelled by owner' t, status from public.hr_leave_requests where id = :'lid';
set request.jwt.claim.sub = :'S';
select 'cancel someone else (expect error)' t; select public.hr_cancel_leave(:'lid');
\echo === ONBOARDING
select 'member starts onboarding (expect error)' t; select public.hr_start_onboarding(:'A','Dayo K.','Engineer',current_date);
set request.jwt.claim.sub = :'H';
select public.hr_start_onboarding(:'A','Dayo K.','Engineer',current_date) as oid \gset
select 'five default tasks' t, count(*) from public.hr_onboarding_tasks where onboarding_id = :'oid';
select 'name too short (expect error)' t; select public.hr_start_onboarding(:'A','D','x',null);
select public.hr_set_task(id, true) from public.hr_onboarding_tasks where onboarding_id = :'oid' and position <= 2;
select 'two of five done' t, count(*) filter (where done) from public.hr_onboarding_tasks where onboarding_id = :'oid';
set request.jwt.claim.sub = :'S';
select 'member sees onboarding (expect 0)' t, count(*) from public.hr_onboarding;
select 'member sees tasks (expect 0)' t, count(*) from public.hr_onboarding_tasks;
select 'member ticks task (expect error)' t; select public.hr_set_task(id, true) from public.hr_onboarding_tasks limit 1;
\echo === APPLICATION STAGES
select 'member moves application (expect error)' t; select public.hr_set_stage('cccccccc-cccc-4ccc-8ccc-cccccccccccc','under_review');
set request.jwt.claim.sub = :'H';
select 'hr officer sees application (expect 1)' t, count(*) from public.job_applications;
select public.hr_set_stage('cccccccc-cccc-4ccc-8ccc-cccccccccccc','under_review');
select 'bad stage (expect error)' t; select public.hr_set_stage('cccccccc-cccc-4ccc-8ccc-cccccccccccc','promoted');
select 'stage now' t, stage from public.job_applications;
\echo === HQ
set request.jwt.claim.sub = :'HQ';
select 'hq sees onboarding (expect 1)' t, count(*) from public.hr_onboarding;
select 'hq adds an officer' t; insert into public.hr_members (user_id, company_id) values (:'S', :'A');
set request.jwt.claim.sub = :'H';
select 'officer adds an officer (expect error)' t; insert into public.hr_members (user_id, company_id) values (:'W', :'A');
\echo === ANON
reset role; set role anon;
select 'anon reads leave (expect error)' t; select count(*) from public.hr_leave_requests;
reset role; set role authenticated;
\echo === HEADCOUNT
set request.jwt.claim.sub = :'H';
select 'officer headcount (expect 3 staff, client not counted)' t, headcount, new_hires, on_leave from public.hr_headcount();
set request.jwt.claim.sub = :'W';
select 'non-officer headcount (expect 0 rows)' t, count(*) from public.hr_headcount();
