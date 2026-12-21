-- General group meetings (migration 0054): who can create, see, join and
-- document. Asserting version: any wrong result raises and aborts.
-- Caller creates temp table gm_users (kind, id) with kinds hq, staff_a,
-- staff_b, client, co_a and the matching auth.users + memberships rows,
-- runs this inside a transaction, then rolls back.
-- Verified 21 Dec 2026 against the live adith schema in a rolled-back
-- transaction: all 12 checks passed.
create temp table gm_results (check_name text, result text); grant all on gm_results to authenticated; grant all on gm_users to authenticated;
do $$
declare
  hq uuid; staff_a uuid; staff_b uuid; client uuid; co_a uuid;
  gm uuid; cm uuid; code text; n int; ok boolean;
  procedure_note text;
begin
  select id into hq from gm_users where kind='hq';
  select id into staff_a from gm_users where kind='staff_a';
  select id into staff_b from gm_users where kind='staff_b';
  select id into client from gm_users where kind='client';
  select id into co_a from gm_users where kind='co_a';

  perform set_config('request.jwt.claims', json_build_object('sub',hq,'role','authenticated')::text, true);
  set local role authenticated;
  insert into public.meetings (company_id, scope, title, starts_at, duration_min, created_by)
    values (null,'general','GM test general',now(),60,hq) returning id, room_code into gm, code;
  insert into gm_results values ('hq creates general','ok');

  perform set_config('request.jwt.claims', json_build_object('sub',staff_a,'role','authenticated')::text, true);
  begin
    insert into public.meetings (company_id, scope, title, starts_at, duration_min, created_by)
      values (null,'general','GM staff general',now(),60,staff_a);
    raise exception 'FAIL staff created general';
  exception when insufficient_privilege or check_violation then
    insert into gm_results values ('staff creates general','refused');
  end;

  perform set_config('request.jwt.claims', json_build_object('sub',hq,'role','authenticated')::text, true);
  begin
    insert into public.meetings (company_id, scope, title, starts_at, duration_min, created_by)
      values (co_a,'general','GM mismatch',now(),60,hq);
    raise exception 'FAIL general with company allowed';
  exception when check_violation then
    insert into gm_results values ('general with company','refused');
  end;
  insert into public.meetings (company_id, scope, title, starts_at, duration_min, created_by)
    values (co_a,'company','GM test company',now(),60,hq) returning id into cm;

  perform set_config('request.jwt.claims', json_build_object('sub',staff_b,'role','authenticated')::text, true);
  select count(*) into n from public.meetings where id=gm;
  if n<>1 then raise exception 'FAIL staff_b cannot see general'; end if;
  select count(*) into n from public.meetings where id=cm;
  if n<>0 then raise exception 'FAIL staff_b sees company A meeting'; end if;
  insert into gm_results values ('staff_b visibility','general yes, company A no');

  perform set_config('request.jwt.claims', json_build_object('sub',client,'role','authenticated')::text, true);
  select count(*) into n from public.meetings where id=gm;
  if n<>0 then raise exception 'FAIL client sees general'; end if;
  insert into gm_results values ('client visibility','general hidden');

  perform set_config('request.jwt.claims', json_build_object('sub',staff_b,'role','authenticated')::text, true);
  if public.meeting_info(code)->>'scope' <> 'general' then raise exception 'FAIL scope label'; end if;
  if public.meeting_info(code)->>'company' <> 'ADITH general group' then raise exception 'FAIL company label'; end if;
  if (public.meeting_info(code)->>'is_host')::boolean then raise exception 'FAIL staff_b host'; end if;
  insert into gm_results values ('staff_b joins general','ok, labelled, not host');
  begin
    perform public.meeting_info((select room_code from public.meetings where id=cm));
    raise exception 'FAIL staff_b joined company A';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    insert into gm_results values ('staff_b joins company A','refused');
  end;

  perform set_config('request.jwt.claims', json_build_object('sub',client,'role','authenticated')::text, true);
  begin
    perform public.meeting_info(code);
    raise exception 'FAIL client joined general';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    insert into gm_results values ('client joins general','refused');
  end;

  perform set_config('request.jwt.claims', json_build_object('sub',hq,'role','authenticated')::text, true);
  if not (public.meeting_info(code)->>'is_host')::boolean then raise exception 'FAIL hq not host'; end if;
  insert into gm_results values ('hq host of general','true');

  perform set_config('request.jwt.claims', json_build_object('sub',staff_b,'role','authenticated')::text, true);
  insert into public.meeting_actions (meeting_id, title) values (gm,'GM test action');
  select company_id is null into ok from public.meeting_actions where meeting_id=gm;
  if not ok then raise exception 'FAIL general action company not null'; end if;
  update public.meetings set notes='GM minutes' where id=gm;
  insert into gm_results values ('staff_b documents general','action + minutes ok');

  perform set_config('request.jwt.claims', json_build_object('sub',client,'role','authenticated')::text, true);
  begin
    insert into public.meeting_actions (meeting_id, title) values (gm,'GM client action');
    raise exception 'FAIL client documented general';
  exception when insufficient_privilege then
    insert into gm_results values ('client documents general','refused');
  end;

  reset role;
  select count(*) into n from public.office_notifications
    where title='General group meeting scheduled' and body='GM test general';
  if n < 2 then raise exception 'FAIL general notifications %', n; end if;
  insert into gm_results values ('general notifications', n || ' staff notified');
end $$;
select check_name, result from gm_results;

