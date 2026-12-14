\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set S '11111111-1111-4111-8111-111111111111'
\set H '88888888-8888-4888-8888-888888888881'
\set J 'cccccccc-cccc-4ccc-8ccc-000000000001'
\set JU 'cccccccc-cccc-4ccc-8ccc-000000000002'
insert into auth.users (id,email) values (:'S','staff@x.test'),(:'H','hr@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'S',:'A','member'),(:'H',:'A','member') on conflict do nothing;
delete from public.hr_members; insert into public.hr_members (user_id, company_id) values (:'H', :'A');
delete from public.job_applications; delete from public.careers_interviews; delete from public.application_counters;
insert into public.job_openings (id, company_id, title, published) values (:'J', :'A', 'Frontend Developer', true), (:'JU', :'A', 'Hidden', false) on conflict (id) do update set published = excluded.published;
update public.ai_settings set value = jsonb_set(jsonb_set(value,'{pass_score}','70'),'{interview_questions}','3') where key='recruitment';
set role service_role;
\echo === START
select 'unpublished role (expect error)' t; select public.careers_interview_start(:'JU','{"name":"Ada Obi","email":"ada@x.test"}',null,'h1');
select 'bad email (expect error)' t; select public.careers_interview_start(:'J','{"name":"Ada Obi","email":"nope"}',null,'h1');
select (public.careers_interview_start(:'J','{"name":"Ada Obi","email":"ADA@x.test","phone":"+234 800"}','cv/a.pdf','hash-ada')->>'id') as i1 \gset
select 'started; email is stored lower case' t, (details->>'email') em, pass_score from public.careers_interviews where id = :'i1';
\echo === TURNS
select 'user answers before a question (expect error)' t; select public.careers_interview_add(:'i1','hash-ada','user','hello');
select 'wrong token (expect error)' t; select public.careers_interview_add(:'i1','stolen','assistant','Tell me about React');
select public.careers_interview_add(:'i1','hash-ada','assistant','Question 1');
select 'answer 1' t, public.careers_interview_add(:'i1','hash-ada','user','I built dashboards with React for four years.') answers;
select 'finish too early (expect error)' t; select public.careers_interview_finish(:'i1','hash-ada',90,'{}','x');
select public.careers_interview_add(:'i1','hash-ada','assistant','Question 2'); select public.careers_interview_add(:'i1','hash-ada','user','I fixed slow renders using memoization.');
select public.careers_interview_add(:'i1','hash-ada','assistant','Question 3'); select 'answer 3' t, public.careers_interview_add(:'i1','hash-ada','user','I want to grow into a lead.') answers;
select 'a 4th answer (expect error)' t; select public.careers_interview_add(:'i1','hash-ada','user','more');
select 'too long (expect error)' t; select public.careers_interview_add(:'i1','hash-ada','assistant',repeat('x',3001));
\echo === SCORING
select 'score out of range (expect error)' t; select public.careers_interview_finish(:'i1','hash-ada',101,'{}','x');
select 'wrong token cannot finish (expect error)' t; select public.careers_interview_finish(:'i1','stolen',100,'{}','x');
select 'below 70 is not submitted' t, public.careers_interview_finish(:'i1','hash-ada',69,'{"skills":60}','Some gaps in depth.') r;
select 'no application was made' t, count(*) from public.job_applications;
select 'interview closed (expect error)' t; select public.careers_interview_add(:'i1','hash-ada','assistant','again');
select 'cannot finish again (expect error)' t; select public.careers_interview_finish(:'i1','hash-ada',100,'{}','x');
\echo === PASS
select (public.careers_interview_start(:'J','{"name":"Bola Ade","email":"bola@x.test","phone":"+234 811","link":"https://github.com/bola","note":"Keen"}','cv/b.pdf','hash-bola')->>'id') as i2 \gset
select public.careers_interview_add(:'i2','hash-bola','assistant','Q1'); select public.careers_interview_add(:'i2','hash-bola','user','a1');
select public.careers_interview_add(:'i2','hash-bola','assistant','Q2'); select public.careers_interview_add(:'i2','hash-bola','user','a2');
select public.careers_interview_add(:'i2','hash-bola','assistant','Q3'); select public.careers_interview_add(:'i2','hash-bola','user','a3');
select 'exactly 70 passes' t, public.careers_interview_finish(:'i2','hash-bola',70,'{"skills":75}','Strong fundamentals.') r;
reset role;
select 'application created with reference, source, cv, link' t, reference, source, cv_path, link, stage, interview_id is not null has_iv from public.job_applications;
select 'score and transcript kept on the application' t, profile->'interview'->>'score' sc, jsonb_array_length(profile->'interview'->'transcript') turns, left(interview_summary, 20) sm from public.job_applications;
select 'interview marked submitted and linked' t, status, application_id is not null linked from public.careers_interviews where id = :'i2';
\echo === PASS MARK CHANGES
update public.ai_settings set value = jsonb_set(value,'{pass_score}','80') where key='recruitment';
set role service_role;
select (public.careers_interview_start(:'J','{"name":"Chi Eze","email":"chi@x.test"}',null,'hash-chi')->>'id') as i3 \gset
select public.careers_interview_add(:'i3','hash-chi','assistant','Q1'); select public.careers_interview_add(:'i3','hash-chi','user','a1');
select public.careers_interview_add(:'i3','hash-chi','assistant','Q2'); select public.careers_interview_add(:'i3','hash-chi','user','a2');
select public.careers_interview_add(:'i3','hash-chi','assistant','Q3'); select public.careers_interview_add(:'i3','hash-chi','user','a3');
select '75 fails when the mark is 80' t, public.careers_interview_finish(:'i3','hash-chi',75,'{}','ok')->>'passed' passed;
\echo === ATTEMPT LIMIT
select public.careers_interview_start(:'J','{"name":"Ada Obi","email":"ada@x.test"}',null,'h2'); select public.careers_interview_start(:'J','{"name":"Ada Obi","email":"ada@x.test"}',null,'h3');
select 'fourth start in a day (expect error)' t; select public.careers_interview_start(:'J','{"name":"Ada Obi","email":"ada@x.test"}',null,'h4');
\echo === NO SHORTCUTS
reset role; set role anon;
select 'website cannot insert an application any more (expect error)' t; insert into public.job_applications (job_id,name,email,consent) values (:'J','Sneaky','s@x.test',true);
select 'anon cannot call finish (expect error)' t; select public.careers_interview_finish(:'i3','hash-chi',100,'{}','x');
select 'anon cannot start (expect error)' t; select public.careers_interview_start(:'J','{"name":"X Y","email":"x@y.zz"}',null,'h9');
select 'anon cannot read interviews (expect error)' t; select count(*) from public.careers_interviews;
reset role; set role authenticated; set request.jwt.claim.sub = :'S';
select 'staff cannot call finish (expect error)' t; select public.careers_interview_finish(:'i3','hash-chi',100,'{}','x');
select 'ordinary staff read no interviews (expect 0)' t, count(*) from public.careers_interviews;
set request.jwt.claim.sub = :'H';
select 'hr officer reads interviews of their company' t, count(*) from public.careers_interviews;
select 'hr officer reads the new application' t, count(*) from public.job_applications;
