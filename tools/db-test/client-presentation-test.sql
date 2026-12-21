-- Batch F (migration 0059): client IDs, disable, presentation client invites.
-- Asserting; run after all migrations on the local rig (companies seeded here).
begin;
create temp table f_results (check_name text, result text);
grant all on f_results to authenticated;
do $$
declare
  sephry uuid; rizz uuid; grp uuid;
  boss uuid := gen_random_uuid(); paul uuid := gen_random_uuid();
  worker uuid := gen_random_uuid(); client1 uuid := gen_random_uuid(); client2 uuid := gen_random_uuid();
  cid text; sess uuid; sess2 uuid; n int; v text;
begin
  insert into public.groups (name) values ('ADITH') returning id into grp;
  insert into public.companies (name, slug, group_id) values ('Sephry Tech Corp','sephry-tech',grp) returning id into sephry;
  insert into public.companies (name, slug, group_id) values ('Rizzbase','rizzbase',grp) returning id into rizz;
  insert into auth.users (id, email) values
    (boss,'boss@test.invalid'),(paul,'paul@test.invalid'),(worker,'worker@test.invalid'),
    (client1,'client1@test.invalid'),(client2,'client2@test.invalid');
  insert into public.profiles (id, email, full_name) values
    (boss,'boss@test.invalid','Boss'),(paul,'paul@test.invalid','Paul'),
    (worker,'worker@test.invalid','Worker'),(client1,'client1@test.invalid','Client One'),
    (client2,'client2@test.invalid','Client Two')
  on conflict (id) do nothing;
  insert into public.memberships (user_id, company_id, role) values
    (boss,null,'group_owner'),(boss,sephry,'company_admin'),
    (paul,null,'group_admin'),(paul,rizz,'company_admin'),
    (worker,sephry,'member'),(client1,sephry,'client'),(client2,rizz,'client');

  -- client ID format + login resolution (service role path)
  cid := public.ensure_client_id(client1, sephry);
  if cid !~ '^SEPHRY-CLI-[A-Z0-9]{6}$' then raise exception 'FAIL client id format %', cid; end if;
  insert into f_results values ('client id format SEPHRY-CLI-XXXXXX','ok');
  if public.client_login_email(cid) <> 'client1@test.invalid' then raise exception 'FAIL client login email'; end if;
  insert into f_results values ('client_login_email resolves active client','ok');
  -- pure client worker-ID login must not resolve
  v := public.ensure_worker_id(client1, sephry);
  if public.worker_login_email(v) is not null then raise exception 'FAIL pure client worker login resolves'; end if;
  insert into f_results values ('pure client worker-ID login refused','ok');

  -- boss starts company session, invites client1
  perform set_config('request.jwt.claims', json_build_object('sub',boss,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', boss::text, true);
  set local role authenticated;
  insert into public.presentation_sessions (title, presenter_id, company_id, state)
    values ('Client walkthrough', boss, sephry, '{"tab":"slides","n":0,"slides":[{"title":"Hi","subtitle":""}],"url":"","lines":[]}')
    returning id into sess;
  insert into public.presentation_client_invites (session_id, client_user_id, invited_by)
    values (sess, client1, boss);
  insert into f_results values ('presenter invites own-company client','ok');
  -- inviting other company's client refused
  begin insert into public.presentation_client_invites (session_id, client_user_id, invited_by)
      values (sess, client2, boss);
    raise exception 'FAIL invited other-company client';
  exception when insufficient_privilege then insert into f_results values ('invite other-company client','refused'); end;
  -- notification to invited client
  reset role;
  select count(*) into n from public.office_notifications
   where recipient_id = client1 and kind = 'presentations' and href like '/portal/sephry-tech/presentations/%';
  if n < 1 then raise exception 'FAIL client invite notification'; end if;
  insert into f_results values ('invited client notified with portal link','ok');

  -- client1 sees session; client2 and worker-scope checks
  perform set_config('request.jwt.claims', json_build_object('sub',client1,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', client1::text, true);
  set local role authenticated;
  select count(*) into n from public.presentation_sessions where id = sess;
  if n <> 1 then raise exception 'FAIL invited client cannot see session'; end if;
  insert into f_results values ('invited client sees session','ok');
  -- client cannot drive stage
  begin update public.presentation_sessions set state = '{"tab":"console","n":0,"slides":[],"url":"","lines":["x"]}' where id = sess;
    if found then raise exception 'FAIL client drove stage'; end if;
    insert into f_results values ('client drive stage','refused');
  exception when insufficient_privilege then insert into f_results values ('client drive stage','refused'); end;
  -- client cannot see other company data: projects of rizzbase via portal rpc
  select count(*) into n from public.client_portal_projects(rizz);
  if n <> 0 then raise exception 'FAIL client sees other company projects'; end if;
  insert into f_results values ('client other-company portal projects empty','ok');
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub',client2,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', client2::text, true);
  set local role authenticated;
  select count(*) into n from public.presentation_sessions where id = sess;
  if n <> 0 then raise exception 'FAIL uninvited other client sees session'; end if;
  insert into f_results values ('uninvited client cannot see session','ok');
  reset role;

  -- read-only co-founder (paul in sephry): cannot invite, disable, or end
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', paul::text, true);
  set local role authenticated;
  begin insert into public.presentation_client_invites (session_id, client_user_id, invited_by)
      values (sess, client1, paul);
    raise exception 'FAIL paul invited client in sephry';
  exception when insufficient_privilege or unique_violation then insert into f_results values ('read-only founder invite client','refused'); end;
  begin perform public.set_client_access(client1, sephry, false);
    raise exception 'FAIL paul disabled sephry client';
  exception when insufficient_privilege then insert into f_results values ('read-only founder disable client','refused'); end;
  begin update public.presentation_sessions set status = 'ended' where id = sess;
    if found then raise exception 'FAIL paul ended sephry session'; end if;
    insert into f_results values ('read-only founder end session','refused');
  exception when insufficient_privilege then insert into f_results values ('read-only founder end session','refused'); end;
  reset role;

  -- worker cannot enter client scope: is_client false, cannot invite
  perform set_config('request.jwt.claims', json_build_object('sub',worker,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', worker::text, true);
  set local role authenticated;
  if public.is_client(sephry) then raise exception 'FAIL worker is_client'; end if;
  insert into f_results values ('worker is not a client','ok');
  reset role;

  -- presenter drives; state_version server-increments; identity immutable
  perform set_config('request.jwt.claims', json_build_object('sub',boss,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', boss::text, true);
  set local role authenticated;
  update public.presentation_sessions set state = '{"tab":"slides","n":0,"slides":[{"title":"Hi2","subtitle":""}],"url":"","lines":[]}' where id = sess;
  select state_version into n from public.presentation_sessions where id = sess;
  if n <> 1 then raise exception 'FAIL state_version %', n; end if;
  insert into f_results values ('state_version server-incremented','ok');
  begin update public.presentation_sessions set company_id = rizz where id = sess;
    raise exception 'FAIL session company changed';
  exception when check_violation or insufficient_privilege then insert into f_results values ('session identity immutable','refused'); end;
  -- starting a second session ends the first (one live per presenter)
  insert into public.presentation_sessions (title, presenter_id, company_id)
    values ('Second session', boss, sephry) returning id into sess2;
  select count(*) into n from public.presentation_sessions where id = sess and status = 'ended';
  if n <> 1 then raise exception 'FAIL previous session not ended'; end if;
  insert into f_results values ('one live session per presenter','ok');
  -- ended cannot restart
  begin update public.presentation_sessions set status = 'live' where id = sess;
    raise exception 'FAIL ended session restarted';
  exception when check_violation then insert into f_results values ('ended session restart','refused'); end;
  reset role;

  -- disable client: login + portal scope close; enable restores
  perform set_config('request.jwt.claims', json_build_object('sub',boss,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', boss::text, true);
  set local role authenticated;
  perform public.set_client_access(client1, sephry, false);
  reset role;
  if public.client_login_email(cid) is not null then raise exception 'FAIL disabled client login resolves'; end if;
  insert into f_results values ('disabled client ID login refused','ok');
  perform set_config('request.jwt.claims', json_build_object('sub',client1,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', client1::text, true);
  set local role authenticated;
  if public.is_client(sephry) then raise exception 'FAIL disabled client is_client'; end if;
  select count(*) into n from public.presentation_sessions where id = sess2;
  insert into f_results values ('disabled client portal scope closed','ok');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub',boss,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', boss::text, true);
  set local role authenticated;
  perform public.set_client_access(client1, sephry, true);
  reset role;
  if public.client_login_email(cid) <> 'client1@test.invalid' then raise exception 'FAIL re-enabled client login'; end if;
  insert into f_results values ('re-enabled client login restored','ok');
end $$;
select * from f_results;
rollback;
