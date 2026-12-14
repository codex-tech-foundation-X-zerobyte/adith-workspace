\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set H '88888888-8888-4888-8888-888888888881'
\set J 'cccccccc-cccc-4ccc-8ccc-000000000001'
\set D1 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'
\set D2 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'
\set D3 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'
insert into auth.users (id,email) values (:'H','hr@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'H',:'A','member') on conflict do nothing;
delete from public.hr_members; insert into public.hr_members (user_id, company_id) values (:'H', :'A');
delete from public.job_applications; delete from public.careers_interviews; delete from public.careers_blocklist; delete from public.careers_devices; delete from public.application_counters;
insert into public.job_openings (id, company_id, title, published) values (:'J', :'A', 'Frontend Developer', true) on conflict (id) do update set published = true;
update public.ai_settings set value = jsonb_set(jsonb_set(jsonb_set(value,'{pass_score}','70'),'{interview_questions}','2'),'{max_attempts}','3') where key='recruitment';
-- helper: run one interview from start to a given score
create or replace function pg_temp.run(p_dev uuid, p_name text, p_email text, p_phone text, p_score int, p_ip text default 'ip1', p_ua text default 'ua1') returns jsonb language plpgsql as $$
declare s jsonb; i uuid; th text := md5(random()::text);
begin
  s := public.careers_interview_start('cccccccc-cccc-4ccc-8ccc-000000000001', jsonb_build_object('name',p_name,'email',p_email,'phone',p_phone), null, th, p_dev, p_ip, p_ua, '{"domain":"fintech"}');
  i := (s->>'id')::uuid;
  perform public.careers_interview_add(i, th, 'assistant', 'Q1 for ' || p_name); perform public.careers_interview_add(i, th, 'user', 'a1');
  perform public.careers_interview_add(i, th, 'assistant', 'Q2'); perform public.careers_interview_add(i, th, 'user', 'a2');
  return public.careers_interview_finish(i, th, p_score, '{}', 'ok') || jsonb_build_object('attempt_no', s->'attempt');
end $$;
grant all on schema pg_temp to public;
set role service_role;
\echo === THREE ATTEMPTS THEN BLOCKED
select 'attempt 1 fails, 2 left' t, pg_temp.run(:'D1','Ada','ada@gmail.com','+234 801 111 2222',40) r;
select 'attempt 2 fails, 1 left' t, pg_temp.run(:'D1','Ada','ada@gmail.com','+234 801 111 2222',55) r;
select 'attempt 3 fails: blocked' t, pg_temp.run(:'D1','Ada','ada@gmail.com','+234 801 111 2222',60) r;
select 'a 4th try on the same device (expect error)' t; select pg_temp.run(:'D1','Ada','ada@gmail.com','+234 801 111 2222',99);
\echo === DIFFERENT NAME, EMAIL AND DEVICE
select 'new device + new name + same email written differently (expect error)' t; select pg_temp.run(:'D2','Someone Else','a.d.a+jobs@gmail.com','+234 700 000 0000',99);
select 'new device + new name + same phone (expect error)' t; select pg_temp.run(:'D2','Another Name','new@mail.test','0801 111 2222',99);
select 'same device with brand new name, email, phone (expect error)' t; select pg_temp.run(:'D1','Totally New','new2@mail.test','+234 900 000 0001',99);
select 'someone else entirely is fine' t, (pg_temp.run(:'D3','Bola','bola@x.test','+234 811 222 3333',90))->>'passed' passed;
reset role;
select 'HR sees all three attempts with numbers' t, string_agg(attempt_no::text || ':' || coalesce(score::text,'-'), ' ' order by created_at) from public.careers_interviews where email_norm = 'ada@gmail.com';
select 'three block rows (device, email, phone)' t, count(*) from public.careers_blocklist where lifted_at is null;
\echo === VARIETY
set role service_role;
select (public.careers_interview_start(:'J','{"name":"Dayo","email":"dayo@x.test"}',null,'th-dayo',:'D3','ipX','uaX','{}')->>'id') as iv \gset
select 'avoid list holds earlier questions (expect > 0)' t, jsonb_array_length(public.careers_interview_state(:'iv','th-dayo')->'avoid') n;
\echo === SIMILAR DEVICE IS FLAGGED, NOT BLOCKED
select 'blocked device had ip1/ua1; a new cookie on the same network and browser' t, (pg_temp.run('e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1','Chi','chi@x.test','+234 822 000 1111',90,'ip1','ua1'))->>'passed' passed;
reset role; select 'flag recorded for HR' t, flag from public.careers_interviews where email_norm='chi@x.test';
\echo === APPEAL
set role authenticated; set request.jwt.claim.sub = :'H';
select 'hr sees the block list' t, count(*) from public.careers_blocklist;
select group_id as g from public.careers_blocklist where lifted_at is null limit 1 \gset
select public.careers_lift_block(:'g');
select 'lifting twice (expect error)' t; select public.careers_lift_block(:'g');
reset role; set role service_role;
select 'after the appeal the applicant may try again, count restarted' t, (pg_temp.run(:'D1','Ada','ada@gmail.com','+234 801 111 2222',30))->>'attempts_left' attempts_left;
reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select 'staff who is not HR cannot lift (expect error)' t; select public.careers_lift_block(gen_random_uuid());
select 'staff cannot read the block list (expect 0)' t, count(*) from public.careers_blocklist;
reset role; set role anon;
select 'anon cannot start (expect error)' t; select public.careers_interview_start('cccccccc-cccc-4ccc-8ccc-000000000001','{}',null,'x',gen_random_uuid(),null,null,'{}');
