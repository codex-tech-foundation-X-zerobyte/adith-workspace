-- Batch D (migration 0057): notifications handle everything.
-- Asserting version; run inside a transaction and roll back (simulated
-- Samuel/Paul + workers on the real companies). Audience rules under test:
-- company events -> that company's staff + HQ founders (read-only co-founder
-- included), never other-company workers or clients; general events -> all
-- staff; finance/leave -> approvers + HQ; actor never self-notified;
-- preferences and 60s dedupe respected; check-in fires on transition only.
begin;
create temp table nd_results (check_name text, result text);
grant all on nd_results to authenticated;
do $$
declare
  sephry uuid; rizz uuid; dept uuid; proj uuid; task uuid; meet uuid; gmeet uuid;
  fin uuid; req uuid; appr uuid; leave uuid; newm uuid;
  sam uuid := gen_random_uuid(); paul uuid := gen_random_uuid();
  w_seph uuid := gen_random_uuid(); w2_seph uuid := gen_random_uuid();
  w_rizz uuid := gen_random_uuid(); cli uuid := gen_random_uuid();
  w_new uuid := gen_random_uuid(); n int; r jsonb;
begin
  -- seed the companies/department when running on a bare local rig
  insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','ADITH')
  on conflict do nothing;
  insert into public.companies (group_id, slug, name) values
    ('99999999-9999-4999-8999-999999999999','sephry-tech','Sephry Tech Corp'),
    ('99999999-9999-4999-8999-999999999999','rizzbase','Rizzbase')
  on conflict (slug) do nothing;
  select id into sephry from public.companies where slug='sephry-tech';
  select id into rizz from public.companies where slug='rizzbase';
  insert into public.departments (company_id, name) values (sephry,'Sim Department D')
  on conflict (company_id, name) do nothing;
  select id into dept from public.departments where company_id=sephry order by created_at limit 1;
  insert into auth.users (id, email) values
    (sam,'sim-d-samuel@test.invalid'),(paul,'sim-d-paul@test.invalid'),
    (w_seph,'sim-d-worker-sephry@test.invalid'),(w2_seph,'sim-d-worker2-sephry@test.invalid'),
    (w_rizz,'sim-d-worker-rizz@test.invalid'),(cli,'sim-d-client@test.invalid'),
    (w_new,'sim-d-new@test.invalid');
  insert into public.memberships (user_id, company_id, role) values
    (sam,null,'group_owner'),(sam,sephry,'company_admin'),
    (paul,null,'group_admin'),(paul,rizz,'company_admin'),
    (w_seph,sephry,'member'),(w2_seph,sephry,'member'),(w_rizz,rizz,'member'),(cli,sephry,'client');
  update public.profiles set full_name='Sim Samuel' where id=sam;
  update public.profiles set full_name='Sim Worker' where id=w_seph;
  delete from public.office_notifications where recipient_id in (sam,paul,w_seph,w2_seph,w_rizz,cli,w_new);

  -- 1. check-in: company staff + HQ founders (incl. read-only Paul), not other company/client/actor
  insert into public.office_presence (user_id, company_id, department_id, status, checked_in_at, planned_until)
  values (w_seph, sephry, dept, 'online', now(), now() + interval '4 hours');
  if not exists (select 1 from public.office_notifications where recipient_id=sam and kind='presence' and title like '%checked in%') then raise exception 'FAIL checkin sam'; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=paul and kind='presence') then raise exception 'FAIL checkin read-only founder paul'; end if;
  if exists (select 1 from public.office_notifications where recipient_id in (w_rizz, cli, w_seph) and kind='presence') then raise exception 'FAIL checkin leaked/self'; end if;
  insert into nd_results values ('check-in -> company staff + HQ founders only','ok');

  -- 2. status flip + repeat check-in same day: quiet
  select count(*) into n from public.office_notifications where kind='presence';
  update public.office_presence set status='busy', checked_in_at=now() where user_id=w_seph;
  if (select count(*) from public.office_notifications where kind='presence') <> n then raise exception 'FAIL repeat checkin storm'; end if;
  insert into nd_results values ('repeat check-in / status flip stays quiet','ok');

  -- 3. check-out, then check-in again: both announced
  update public.office_presence set status='offline', checked_out_at=now() where user_id=w_seph;
  if not exists (select 1 from public.office_notifications where recipient_id=sam and title like '%checked out%') then raise exception 'FAIL checkout'; end if;
  update public.office_presence set status='online', checked_in_at=now(), checked_out_at=null where user_id=w_seph;
  select count(*) into n from public.office_notifications where recipient_id=sam and kind='presence' and title like '%checked in%';
  if n <> 2 then raise exception 'FAIL re-checkin count %', n; end if;
  insert into nd_results values ('check-out and re-check-in announced','ok');

  -- 4. project added + finished
  insert into public.projects (company_id, name, owner_id) values (sephry,'Sim Project D',w_seph) returning id into proj;
  if not exists (select 1 from public.office_notifications where recipient_id=sam and kind='projects') then raise exception 'FAIL project sam'; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=paul and kind='projects') then raise exception 'FAIL project paul'; end if;
  if exists (select 1 from public.office_notifications where recipient_id in (w_rizz,w_seph) and kind='projects') then raise exception 'FAIL project leak/self'; end if;
  update public.projects set status='done' where id=proj;
  if not exists (select 1 from public.office_notifications where recipient_id=w2_seph and title='Project finished') then raise exception 'FAIL project done'; end if;
  insert into nd_results values ('project added/finished -> company + HQ','ok');

  -- 5. dedupe: identical project insert inside 60s does not double-notify
  insert into public.projects (company_id, name, owner_id) values (sephry,'Sim Project D',w_seph);
  select count(*) into n from public.office_notifications where recipient_id=sam and kind='projects' and title like '%added a project%';
  insert into public.projects (company_id, name, owner_id) values (sephry,'Sim Project D',w_seph);
  if (select count(*) from public.office_notifications where recipient_id=sam and kind='projects' and title like '%added a project%') <> n then raise exception 'FAIL dedupe'; end if;
  insert into nd_results values ('identical notification inside 60s deduped','ok');

  -- 6. task created/assigned/done/commented
  perform set_config('request.jwt.claim.sub', sam::text, true);
  insert into public.tasks (company_id, project_id, title, assignee_id, created_by)
  values (sephry, proj, 'Sim task D', w_seph, sam) returning id into task;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and title='Task assigned to you') then raise exception 'FAIL task assigned'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w_seph and title like '%created a task%') then raise exception 'FAIL assignee double'; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=paul and title like '%created a task%') then raise exception 'FAIL task created broadcast'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind='tasks') then raise exception 'FAIL task leak'; end if;
  insert into public.task_comments (task_id, author_id, body) values (task, w_seph, 'working on it');
  if not exists (select 1 from public.office_notifications where recipient_id=sam and title like '%comment%') then raise exception 'FAIL task comment'; end if;
  perform set_config('request.jwt.claim.sub', w_seph::text, true);
  update public.tasks set status='done' where id=task;
  if not exists (select 1 from public.office_notifications where recipient_id=sam and title='Task done') then raise exception 'FAIL task done sam'; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=w2_seph and title='Task done') then raise exception 'FAIL task done broadcast'; end if;
  insert into nd_results values ('task created/assigned/commented/done','ok');

  -- 7. document uploaded + decision posted
  insert into public.documents (company_id, title, storage_path, mime_type, size_bytes, uploaded_by)
  values (sephry,'Sim doc D', sephry::text||'/sim-d.pdf','application/pdf',100,w_seph);
  if not exists (select 1 from public.office_notifications where recipient_id=sam and kind='documents') then raise exception 'FAIL document'; end if;
  insert into public.office_decisions (company_id, title, body, created_by)
  values (sephry,'Sim decision D','body',sam);
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and kind='announcements') then raise exception 'FAIL decision'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind in ('documents','announcements')) then raise exception 'FAIL doc/decision leak'; end if;
  insert into nd_results values ('document + decision -> company + HQ','ok');

  -- 8. meetings: company scheduled/ended scoped; general reaches all staff
  perform set_config('request.jwt.claim.sub', sam::text, true);
  insert into public.meetings (company_id, title, starts_at, created_by)
  values (sephry,'Sim meeting D', now()+interval '1 hour', sam) returning id into meet;
  if exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind='meetings') then raise exception 'FAIL meeting leak'; end if;
  update public.meetings set ended_at=now() where id=meet;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and title='Meeting ended') then raise exception 'FAIL meeting ended'; end if;
  insert into public.meetings (company_id, scope, title, starts_at, created_by)
  values (null,'general','Sim general D', now()+interval '1 hour', sam) returning id into gmeet;
  if not exists (select 1 from public.office_notifications where recipient_id=w_rizz and title like 'General group meeting%') then raise exception 'FAIL general meeting all staff'; end if;
  update public.meetings set ended_at=now() where id=gmeet;
  if not exists (select 1 from public.office_notifications where recipient_id=w_rizz and title='General group meeting ended') then raise exception 'FAIL general ended'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=cli and kind='meetings') then raise exception 'FAIL meeting to client'; end if;
  insert into nd_results values ('meeting scheduled/ended, general = all staff','ok');

  -- 9. finance: approvers + HQ only; decision back to requester
  insert into public.finance_requests (company_id, requester_id, title, amount)
  values (sephry, w_seph, 'Sim finance D', 500000) returning id into fin;
  if not exists (select 1 from public.office_notifications where recipient_id=sam and kind='finance') then raise exception 'FAIL finance approver'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w2_seph and kind='finance') then raise exception 'FAIL finance to worker'; end if;
  perform set_config('request.jwt.claim.sub', sam::text, true);
  update public.finance_requests set status='approved' where id=fin;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and kind='finance' and title like '%approved%') then raise exception 'FAIL finance decided'; end if;
  insert into nd_results values ('finance request/decided scoped to approvers','ok');

  -- 10. client request + staff reply
  insert into public.client_requests (company_id, requested_by, title)
  values (sephry, cli, 'Sim request D') returning id into req;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and kind='requests') then raise exception 'FAIL client request staff'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind='requests') then raise exception 'FAIL client request leak'; end if;
  insert into public.client_request_replies (request_id, author_id, body) values (req, sam, 'on it');
  if not exists (select 1 from public.office_notifications where recipient_id=cli and kind='requests') then raise exception 'FAIL reply to client'; end if;
  insert into nd_results values ('client request -> staff, reply -> client','ok');

  -- 11. new member joined + welcome; department placement + admin
  insert into public.memberships (user_id, company_id, role) values (w_new, sephry, 'member') returning id into newm;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and kind='people' and title like '%joined%') then raise exception 'FAIL joined broadcast'; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=w_new and title like 'Welcome%') then raise exception 'FAIL welcome'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind='people') then raise exception 'FAIL joined leak'; end if;
  insert into public.membership_departments (membership_id, department_id) values (newm, dept);
  if not exists (select 1 from public.office_notifications where recipient_id=w_new and title like '%placed in%') then raise exception 'FAIL placement'; end if;
  update public.membership_departments set is_admin=true where membership_id=newm and department_id=dept;
  if not exists (select 1 from public.office_notifications where recipient_id=w_new and title like '%department admin%') then raise exception 'FAIL dept admin'; end if;
  insert into nd_results values ('joined/welcome/placement/department-admin','ok');

  -- 12. presentation started: company scoped, general all staff
  insert into public.presentation_sessions (title, presenter_id, company_id) values ('Sim pres D', sam, sephry);
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and kind='presentations') then raise exception 'FAIL presentation company'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind='presentations') then raise exception 'FAIL presentation leak'; end if;
  insert into public.presentation_sessions (title, presenter_id, company_id) values ('Sim pres general D', sam, null);
  if not exists (select 1 from public.office_notifications where recipient_id=w_rizz and kind='presentations') then raise exception 'FAIL presentation general'; end if;
  insert into nd_results values ('presentation started scoped/general','ok');

  -- 13. leave: approvers only, decision to person
  insert into public.hr_leave_requests (company_id, user_id, leave_type, starts_on, ends_on)
  values (sephry, w_seph, 'annual', current_date+7, current_date+9) returning id into leave;
  if not exists (select 1 from public.office_notifications where recipient_id=sam and title like '%requested leave%') then raise exception 'FAIL leave approver'; end if;
  if exists (select 1 from public.office_notifications where recipient_id=w2_seph and title like '%leave%') then raise exception 'FAIL leave to worker'; end if;
  update public.hr_leave_requests set status='approved', decided_by=sam where id=leave;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and title='Leave approved') then raise exception 'FAIL leave decided'; end if;
  insert into nd_results values ('leave requested/decided scoped','ok');

  -- 14. approval requested/decided (0049 path still works)
  insert into public.approvals (company_id, title, requested_by) values (sephry,'Sim approval D',w_seph) returning id into appr;
  if not exists (select 1 from public.office_notifications where recipient_id=sam and kind='approvals' and title='Approval requested') then raise exception 'FAIL approval requested'; end if;
  update public.approvals set status='approved', decided_by=sam where id=appr;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and title='Approval approved') then raise exception 'FAIL approval decided'; end if;
  insert into nd_results values ('approval requested/decided','ok');

  -- 15. preference off suppresses in-app for that kind only
  insert into public.notification_preferences (user_id, push, events)
  values (sam, true, '{"presence":{"in_app":false}}'::jsonb)
  on conflict (user_id) do update set events='{"presence":{"in_app":false}}'::jsonb;
  select count(*) into n from public.office_notifications where recipient_id=sam and kind='presence';
  update public.office_presence set status='offline', checked_out_at=now() where user_id=w_seph;
  update public.office_presence set status='online', checked_in_at=now(), checked_out_at=null where user_id=w_seph;
  if (select count(*) from public.office_notifications where recipient_id=sam and kind='presence') <> n then raise exception 'FAIL preference suppress'; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=paul and kind='presence' and created_at > now()-interval '5 seconds') then raise exception 'FAIL preference only affects sam'; end if;
  insert into nd_results values ('per-kind in-app preference suppresses','ok');

  -- 16. test notification: lands for self, throttled, reports devices
  perform set_config('request.jwt.claim.sub', w_seph::text, true);
  r := public.send_test_notification();
  if not (r->>'ok')::boolean or (r->>'devices')::int <> 0 then raise exception 'FAIL test rpc %', r; end if;
  if not exists (select 1 from public.office_notifications where recipient_id=w_seph and kind='test') then raise exception 'FAIL test row'; end if;
  r := public.send_test_notification();
  if not coalesce((r->>'throttled')::boolean,false) then raise exception 'FAIL test throttle %', r; end if;
  insert into nd_results values ('test notification lands + throttled + device count','ok');
end $$;
select * from nd_results;
rollback;
