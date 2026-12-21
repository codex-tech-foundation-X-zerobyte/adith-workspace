-- Task comments (migration 0060): HQ owner comments in own company with
-- the zero-UUID placeholder AND the real company_id; own-company member,
-- assignee and department member comment; cross-company read-only
-- co-founder refused; comment notification reaches assignee/creator.
-- Asserting, rolled back. Run against live adith schema.
begin;
create temp table tc_results (check_name text, result text);
grant all on tc_results to authenticated;
do $$
declare
  sephry uuid; rizz uuid; dept uuid;
  sam uuid := gen_random_uuid(); paul uuid := gen_random_uuid();
  worker uuid := gen_random_uuid(); assignee uuid := gen_random_uuid();
  tsk uuid; n int;
begin
  select id into sephry from public.companies where slug='sephry-tech';
  select id into rizz from public.companies where slug='rizzbase';
  select id into dept from public.departments where company_id=sephry limit 1;
  insert into auth.users (id, email) values
    (sam,'sim-sam@test.invalid'),(paul,'sim-paul2@test.invalid'),
    (worker,'sim-worker2@test.invalid'),(assignee,'sim-assignee@test.invalid');
  insert into public.memberships (user_id, company_id, role, department_id) values
    (sam,null,'group_owner',null),(sam,sephry,'company_admin',null),
    (paul,null,'group_admin',null),(paul,rizz,'company_admin',null),
    (worker,sephry,'member',dept),(assignee,sephry,'member',dept);
  insert into public.tasks (company_id, department_id, title, created_by, assignee_id)
    values (sephry, dept, 'TC test task', sam, assignee) returning id into tsk;

  -- Samuel (HQ + Sephry admin), zero placeholder: the exact broken path
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  set local role authenticated;
  insert into public.task_comments(task_id,company_id,author_id,body)
    values(tsk,'00000000-0000-0000-0000-000000000000',sam,'sam placeholder comment');
  insert into tc_results values ('hq owner own company, placeholder','ok');
  -- Samuel, real company_id (new app path)
  insert into public.task_comments(task_id,company_id,author_id,body) values(tsk,sephry,sam,'sam real comment');
  insert into tc_results values ('hq owner own company, real company','ok');
  -- notification: assignee notified of sam's comments, author not self-notified
  reset role;
  select count(*) into n from public.office_notifications where recipient_id=assignee and title like '%comment%';
  if n < 1 then raise exception 'FAIL assignee not notified (%)', n; end if;
  insert into tc_results values ('assignee notification','ok '||n);

  -- own-company department member comments
  perform set_config('request.jwt.claims', json_build_object('sub',worker,'role','authenticated')::text, true);
  set local role authenticated;
  insert into public.task_comments(task_id,company_id,author_id,body) values(tsk,sephry,worker,'worker comment');
  insert into tc_results values ('department member','ok');

  -- assignee comments
  perform set_config('request.jwt.claims', json_build_object('sub',assignee,'role','authenticated')::text, true);
  insert into public.task_comments(task_id,company_id,author_id,body) values(tsk,sephry,assignee,'assignee comment');
  insert into tc_results values ('assignee','ok');

  -- Paul: HQ co-founder, read-only in Sephry — refused both ways
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  begin
    insert into public.task_comments(task_id,company_id,author_id,body) values(tsk,sephry,paul,'paul comment');
    raise exception 'FAIL paul commented cross-company';
  exception when insufficient_privilege then insert into tc_results values ('cross-company read-only, real company','refused'); end;
  begin
    insert into public.task_comments(task_id,company_id,author_id,body)
      values(tsk,'00000000-0000-0000-0000-000000000000',paul,'paul placeholder comment');
    raise exception 'FAIL paul commented cross-company via placeholder';
  exception when insufficient_privilege then insert into tc_results values ('cross-company read-only, placeholder','refused'); end;
  -- but Paul can still READ the comments
  select count(*) into n from public.task_comments where task_id=tsk;
  if n <> 4 then raise exception 'FAIL paul read count %', n; end if;
  insert into tc_results values ('cross-company read','ok '||n);
  reset role;
end $$;
select * from tc_results;
rollback;
