-- HQ/general vs company projects (0061): HQ list query returns general
-- only; company project visible inside company to staff and read-only
-- co-founder, writable only by own staff; worker cannot create general;
-- HQ task + comment under general project work. Rolled back.
begin;
create temp table hp_results (check_name text, result text);
grant all on hp_results to authenticated;
do $$
declare
  sephry uuid; rizz uuid;
  sam uuid := gen_random_uuid(); paul uuid := gen_random_uuid(); worker uuid := gen_random_uuid();
  cp uuid; gp uuid; tsk uuid; n int;
begin
  select id into sephry from public.companies where slug='sephry-tech';
  select id into rizz from public.companies where slug='rizzbase';
  insert into auth.users (id, email) values
    (sam,'sim-sam3@test.invalid'),(paul,'sim-paul3@test.invalid'),(worker,'sim-worker3@test.invalid');
  insert into public.memberships (user_id, company_id, role) values
    (sam,null,'group_owner'),(sam,sephry,'company_admin'),
    (paul,null,'group_admin'),(paul,rizz,'company_admin'),
    (worker,sephry,'member');

  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  set local role authenticated;
  insert into public.projects(company_id,name,owner_id) values(sephry,'Sephry private project',sam) returning id into cp;
  insert into public.projects(scope,company_id,name,owner_id) values('general',null,'HQ together project',sam) returning id into gp;
  -- the HQ page query
  select count(*) into n from public.projects where scope='general' and id in (cp,gp);
  if n <> 1 then raise exception 'FAIL hq list count %', n; end if;
  insert into hp_results values ('hq list = general only','ok');
  -- HQ task + comment under general project
  insert into public.tasks(project_id,title,created_by,assignee_id) values(gp,'HQ task',sam,paul) returning id into tsk;
  insert into public.task_comments(task_id,company_id,author_id,body) values(tsk,null,sam,'hq comment');
  insert into hp_results values ('hq task + comment','ok');

  -- Paul read-only in Sephry: sees company project inside company, cannot write it
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  select count(*) into n from public.projects where id=cp;
  if n <> 1 then raise exception 'FAIL paul cannot read sephry project in company'; end if;
  insert into hp_results values ('co-founder reads company project in company','ok');
  begin
    update public.projects set name='hacked' where id=cp;
    if found then raise exception 'FAIL paul updated sephry project'; end if;
    insert into hp_results values ('co-founder write company project','refused');
  exception when insufficient_privilege then insert into hp_results values ('co-founder write company project','refused'); end;

  -- worker: sees own company + general read, cannot create general, no other company
  perform set_config('request.jwt.claims', json_build_object('sub',worker,'role','authenticated')::text, true);
  select count(*) into n from public.projects where id in (cp,gp);
  if n <> 2 then raise exception 'FAIL worker visibility %', n; end if;
  insert into hp_results values ('worker sees own company + general read','ok');
  begin
    insert into public.projects(scope,company_id,name,owner_id) values('general',null,'worker hq project',worker);
    raise exception 'FAIL worker created general project';
  exception when insufficient_privilege then insert into hp_results values ('worker create general','refused'); end;
  begin
    insert into public.projects(company_id,name,owner_id) values(rizz,'worker rizz project',worker);
    raise exception 'FAIL worker created rizzbase project';
  exception when insufficient_privilege then insert into hp_results values ('worker create other company','refused'); end;
  reset role;
end $$;
select * from hp_results;
rollback;
