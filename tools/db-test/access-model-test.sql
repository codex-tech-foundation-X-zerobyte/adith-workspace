-- Access model (migration 0055): co-founder read-only, owner grant/revoke,
-- worker isolation. Asserting version; run inside a transaction and roll
-- back (setup creates simulated Samuel/Paul/Ekpo + workers on the real
-- companies). Verified 21 Dec 2026 against the live adith schema.
begin;
create temp table am_results (check_name text, result text);
grant all on am_results to authenticated;
create temp table am_users (kind text, id uuid);
grant all on am_users to authenticated;
do $$
declare
  sephry uuid; sterling uuid; rizz uuid;
  sam uuid := gen_random_uuid(); paul uuid := gen_random_uuid(); ekpo uuid := gen_random_uuid();
  w_seph uuid := gen_random_uuid(); w_rizz uuid := gen_random_uuid();
  proj uuid; tsk uuid; dept uuid; n int; wid text;
begin
  select id into sephry from public.companies where slug='sephry-tech';
  select id into sterling from public.companies where slug='sterling-technologies';
  select id into rizz from public.companies where slug='rizzbase';
  insert into auth.users (id, email) values
    (sam,'sim-samuel@test.invalid'),(paul,'sim-paul@test.invalid'),(ekpo,'sim-ekpo@test.invalid'),
    (w_seph,'sim-worker-sephry@test.invalid'),(w_rizz,'sim-worker-rizz@test.invalid');
  insert into am_users values ('sam',sam),('paul',paul),('ekpo',ekpo),('w_seph',w_seph),('w_rizz',w_rizz);
  insert into public.memberships (user_id, company_id, role) values
    (sam,null,'group_owner'),(sam,sephry,'company_admin'),
    (paul,null,'group_admin'),(paul,rizz,'company_admin'),
    (ekpo,null,'group_admin'),(ekpo,sterling,'company_admin'),
    (w_seph,sephry,'member'),(w_rizz,rizz,'member');
  insert into public.projects (company_id, name, owner_id) values (sephry,'AM test project',sam) returning id into proj;
  insert into public.tasks (project_id, company_id, title, created_by) values (proj,sephry,'AM test task',sam) returning id into tsk;
  select id into dept from public.departments where company_id=sephry limit 1;

  -- Paul in Sephry: read works
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where id=proj;
  if n<>1 then raise exception 'FAIL paul cannot read sephry project'; end if;
  insert into am_results values ('paul reads sephry','ok');
  -- every write refused
  begin insert into public.tasks (project_id,company_id,title,created_by) values (proj,sephry,'paul task',paul);
    raise exception 'FAIL paul inserted task'; exception when insufficient_privilege then insert into am_results values ('paul insert task sephry','refused'); end;
  begin update public.tasks set title='hacked' where id=tsk;
    if found then raise exception 'FAIL paul updated task'; end if;
    insert into am_results values ('paul update task sephry','refused');
  exception when insufficient_privilege then insert into am_results values ('paul update task sephry','refused'); end;
  begin delete from public.tasks where id=tsk;
    if found then raise exception 'FAIL paul deleted task'; end if;
    insert into am_results values ('paul delete task sephry','refused');
  exception when insufficient_privilege then insert into am_results values ('paul delete task sephry','refused'); end;
  begin insert into public.office_decisions (company_id,title,body,created_by) values (sephry,'paul decision','x',paul);
    raise exception 'FAIL paul decision'; exception when insufficient_privilege then insert into am_results values ('paul decision sephry','refused'); end;
  begin insert into public.meetings (company_id,scope,title,starts_at,duration_min,created_by) values (sephry,'company','paul meeting',now(),30,paul);
    raise exception 'FAIL paul meeting'; exception when insufficient_privilege then insert into am_results values ('paul meeting sephry','refused'); end;
  begin insert into public.memberships (user_id,company_id,role) values (paul,sephry,'member');
    raise exception 'FAIL paul self-invited'; exception when insufficient_privilege then insert into am_results values ('paul self membership sephry','refused'); end;
  begin perform public.grant_company_write(sephry, paul);
    raise exception 'FAIL paul self grant'; exception when insufficient_privilege then insert into am_results values ('paul self grant','refused'); end;
  begin update public.companies set name='Hacked' where id=sephry;
    if found then raise exception 'FAIL paul renamed sephry'; end if;
    insert into am_results values ('paul rename sephry','refused');
  exception when insufficient_privilege then insert into am_results values ('paul rename sephry','refused'); end;
  -- Paul writes in own company + HQ general meeting
  insert into public.projects (company_id,name,owner_id) values (rizz,'Paul own project',paul);
  insert into public.meetings (company_id,scope,title,starts_at,duration_min,created_by) values (null,'general','AM general',now(),30,paul);
  insert into am_results values ('paul writes rizzbase + HQ general','ok');

  -- Samuel (Sephry owner) grants Paul write in Sephry
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  perform public.grant_company_write(sephry, paul);
  insert into am_results values ('samuel grants paul sephry write','ok');
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  insert into public.tasks (project_id,company_id,title,created_by) values (proj,sephry,'paul granted task',paul);
  insert into am_results values ('paul writes sephry after grant','ok');
  -- but grant does not let Paul manage Sephry people
  begin insert into public.memberships (user_id,company_id,role) values (paul,sephry,'company_admin');
    raise exception 'FAIL paul membership with grant'; exception when insufficient_privilege then insert into am_results values ('paul people mgmt with grant','refused'); end;
  -- revoke -> refused again
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  perform public.revoke_company_write(sephry, paul);
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  begin insert into public.tasks (project_id,company_id,title,created_by) values (proj,sephry,'paul after revoke',paul);
    raise exception 'FAIL paul wrote after revoke'; exception when insufficient_privilege then insert into am_results values ('paul writes sephry after revoke','refused'); end;

  -- Ekpo in Rizzbase: read yes, write no; Ekpo writes Sterling
  perform set_config('request.jwt.claims', json_build_object('sub',ekpo,'role','authenticated')::text, true);
  select count(*) into n from public.projects where company_id=rizz;
  if n<1 then raise exception 'FAIL ekpo cannot read rizzbase'; end if;
  begin insert into public.projects (company_id,name,owner_id) values (rizz,'ekpo rizz project',ekpo);
    raise exception 'FAIL ekpo wrote rizzbase'; exception when insufficient_privilege then insert into am_results values ('ekpo reads rizzbase, write','refused'); end;
  insert into public.projects (company_id,name,owner_id) values (sterling,'Ekpo own project',ekpo);
  insert into am_results values ('ekpo writes sterling','ok');
  -- Samuel read-only in Rizzbase/Sterling despite group_owner
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  begin insert into public.projects (company_id,name,owner_id) values (rizz,'sam rizz project',sam);
    raise exception 'FAIL samuel wrote rizzbase'; exception when insufficient_privilege then insert into am_results values ('samuel writes rizzbase','refused'); end;
  insert into public.tasks (project_id,company_id,title,created_by) values (proj,sephry,'samuel own task',sam);
  insert into am_results values ('samuel writes sephry','ok');

  -- Worker isolation: Sephry worker cannot see/write Rizzbase, and vice versa
  perform set_config('request.jwt.claims', json_build_object('sub',w_seph,'role','authenticated')::text, true);
  select count(*) into n from public.projects where company_id=rizz;
  if n<>0 then raise exception 'FAIL sephry worker sees rizzbase'; end if;
  select count(*) into n from public.companies where id=rizz;
  insert into am_results values ('sephry worker rizzbase company visible', n::text);
  begin insert into public.projects (company_id,name,owner_id) values (rizz,'worker rizz',w_seph);
    raise exception 'FAIL worker wrote rizzbase'; exception when insufficient_privilege then insert into am_results values ('sephry worker writes rizzbase','refused'); end;
  begin insert into public.memberships (user_id,company_id,role) values (w_seph,rizz,'member');
    raise exception 'FAIL worker self membership'; exception when insufficient_privilege then insert into am_results values ('worker self membership other company','refused'); end;
  select count(*) into n from public.memberships where company_id=rizz;
  insert into am_results values ('sephry worker rizzbase memberships visible', n::text);
  perform set_config('request.jwt.claims', json_build_object('sub',w_rizz,'role','authenticated')::text, true);
  select count(*) into n from public.projects where id=proj;
  if n<>0 then raise exception 'FAIL rizz worker sees sephry project'; end if;
  insert into am_results values ('rizzbase worker sephry project','hidden');

  -- Worker IDs: format, prefix, stable, visibility
  reset role;
  perform set_config('request.jwt.claims', '', true);
  wid := public.ensure_worker_id(w_seph, sephry);
  if wid !~ '^SEPHRY-[A-Z0-9]{6}$' then raise exception 'FAIL worker id format %', wid; end if;
  if public.ensure_worker_id(w_seph, sephry) <> wid then raise exception 'FAIL worker id not stable'; end if;
  insert into am_results values ('worker id format+stable', wid);
  perform set_config('request.jwt.claims', json_build_object('sub',w_rizz,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.worker_ids where user_id=w_seph;
  if n<>0 then raise exception 'FAIL other worker sees worker id'; end if;
  insert into am_results values ('other worker sees worker id','hidden');
  reset role;
end $$;
select * from am_results;
rollback;
