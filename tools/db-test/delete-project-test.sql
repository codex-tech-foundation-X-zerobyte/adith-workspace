-- Delete project (migration 0064): company admin soft-deletes with typed
-- name, project+tasks vanish, restore brings them back; member and
-- read-only co-founder refused; HQ project group-owner only; plain update
-- of deleted_at refused. Asserting, rolled back. Run against live schema.
begin;
create temp table dp_results (check_name text, result text);
grant all on dp_results to authenticated;
do $$
declare
  sephry uuid; rizz uuid;
  sam uuid := gen_random_uuid(); paul uuid := gen_random_uuid(); worker uuid := gen_random_uuid();
  proj uuid; hqproj uuid; n int; r jsonb;
begin
  select id into sephry from public.companies where slug='sephry-tech';
  select id into rizz from public.companies where slug='rizzbase';
  insert into auth.users (id, email) values
    (sam,'sim-dp-sam@test.invalid'),(paul,'sim-dp-paul@test.invalid'),(worker,'sim-dp-worker@test.invalid');
  insert into public.memberships (user_id, company_id, role) values
    (sam,null,'group_owner'),(sam,sephry,'company_admin'),
    (paul,null,'group_admin'),(paul,rizz,'company_admin'),
    (worker,sephry,'member');
  insert into public.projects (company_id, name, owner_id) values (sephry,'Disposable Delete Test',sam) returning id into proj;
  insert into public.tasks (project_id, title) values (proj,'task inside disposable');
  insert into public.projects (scope, company_id, name, owner_id) values ('general',null,'Disposable HQ Test',sam) returning id into hqproj;

  -- member refused
  perform set_config('request.jwt.claims', json_build_object('sub',worker,'role','authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.delete_project(proj,'Disposable Delete Test');
    raise exception 'FAIL member deleted project';
  exception when insufficient_privilege then insert into dp_results values ('member refused','ok'); end;
  reset role;

  -- read-only co-founder (Paul in Sephry) refused
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.delete_project(proj,'Disposable Delete Test');
    raise exception 'FAIL read-only co-founder deleted project';
  exception when insufficient_privilege then insert into dp_results values ('read-only co-founder refused','ok'); end;
  -- Paul (group_admin, not owner) refused HQ project
  begin
    perform public.delete_project(hqproj,'Disposable HQ Test');
    raise exception 'FAIL group_admin deleted HQ project';
  exception when insufficient_privilege then insert into dp_results values ('hq group_admin refused','ok'); end;
  reset role;

  -- wrong confirm name refused
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.delete_project(proj,'Wrong Name');
    raise exception 'FAIL wrong name accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    insert into dp_results values ('wrong confirm name refused','ok'); end;

  -- plain update of deleted_at refused (guard)
  begin
    update public.projects set deleted_at = now() where id = proj;
    raise exception 'FAIL plain soft-delete update allowed';
  exception when insufficient_privilege then insert into dp_results values ('plain update guard','ok'); end;

  -- admin deletes properly
  r := public.delete_project(proj,'Disposable Delete Test');
  if not (r->>'deleted')::boolean then raise exception 'FAIL delete result %', r; end if;
  insert into dp_results values ('company admin deletes','ok tasks_hidden='||(r->>'tasks_hidden'));

  -- member no longer sees project or its task; admin sees it in trash
  perform set_config('request.jwt.claims', json_build_object('sub',worker,'role','authenticated')::text, true);
  select count(*) into n from public.projects where id = proj;
  if n <> 0 then raise exception 'FAIL member still sees deleted project'; end if;
  select count(*) into n from public.tasks where project_id = proj;
  if n <> 0 then raise exception 'FAIL member still sees deleted project task'; end if;
  insert into dp_results values ('hidden from member incl tasks','ok');
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  select count(*) into n from public.projects where id = proj and deleted_at is not null;
  if n <> 1 then raise exception 'FAIL admin trash view'; end if;
  insert into dp_results values ('admin trash view','ok');
  reset role;
  select count(*) into n from public.office_notifications where company_id = sephry and title = 'Project deleted';
  if n < 1 then raise exception 'FAIL delete notification'; end if;
  insert into dp_results values ('delete notification','ok '||n);
  select count(*) into n from public.audit_log where action='project.deleted' and target_id = proj::text;
  if n < 1 then raise exception 'FAIL audit log'; end if;
  insert into dp_results values ('audit log','ok');

  -- restore
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  set local role authenticated;
  r := public.restore_project(proj);
  if not (r->>'restored')::boolean then raise exception 'FAIL restore %', r; end if;
  select count(*) into n from public.projects where id = proj and deleted_at is null;
  if n <> 1 then raise exception 'FAIL restored visible'; end if;
  insert into dp_results values ('restore','ok');

  -- group owner deletes HQ project
  r := public.delete_project(hqproj,'Disposable HQ Test');
  if not (r->>'deleted')::boolean then raise exception 'FAIL hq delete %', r; end if;
  insert into dp_results values ('group owner deletes HQ project','ok');
  reset role;
end $$;
select * from dp_results;
rollback;
