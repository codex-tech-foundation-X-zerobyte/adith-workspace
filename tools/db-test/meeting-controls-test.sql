\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set B 'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb'
\set S '11111111-1111-4111-8111-111111111111'
\set C '22222222-2222-4222-8222-222222222222'
\set HQ '33333333-3333-4333-8333-333333333333'
\set H '88888888-8888-4888-8888-888888888881'
\set W '88888888-8888-4888-8888-888888888882'
\set X '88888888-8888-4888-8888-888888888883'
insert into auth.users (id,email) values (:'S','staff@x.test'),(:'C','client@x.test'),(:'HQ','hq@x.test'),(:'H','hr@x.test'),(:'W','worker@x.test'),(:'X','other@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A'),(:'B','99999999-9999-4999-8999-999999999999','co-b','Company B') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'S',:'A','member'),(:'H',:'A','member'),(:'W',:'A','member'),(:'C',:'A','client'),(:'X',:'B','member') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'HQ',null,'group_admin') on conflict do nothing;
update public.profiles set full_name = 'Sam Staff' where id = :'S'; update public.profiles set full_name = 'Hana HR' where id = :'H';
\echo === MEETING CONTROLS (S creates the meeting and is host; H is staff; X is staff of another company; C is a client)
insert into public.meetings (id, company_id, title, starts_at, duration_min, created_by, join_access) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', :'A', 'Planning', now(), 60, :'S', 'signed_in');
select room_code as rc from public.meetings where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' \gset
set role authenticated;
set request.jwt.claim.sub = :'H';
select 'staff can open the join page; flags default off' t, (meeting_info->>'locked') l, (meeting_info->>'waiting_room') w, (meeting_info->>'is_host') h from (select public.meeting_info(:'rc')) x;
select 'a non-host cannot change controls (expect error)' t; select public.set_meeting_controls(:'rc', true, null);
set request.jwt.claim.sub = :'S';
select 'host locks and turns on waiting room' t, public.set_meeting_controls(:'rc', true, true);
select 'host can still enter a locked meeting' t, (public.join_meeting(:'rc')->>'is_host') h;
set request.jwt.claim.sub = :'H';
select 'locked: page refuses staff (expect error)' t; select public.meeting_info(:'rc');
select 'locked: key refused (expect error)' t; select public.join_meeting(:'rc');
set request.jwt.claim.sub = :'S';
select 'host unlocks, leaves waiting room on' t, public.set_meeting_controls(:'rc', false, null);
set request.jwt.claim.sub = :'H';
select 'unlocked: staff can see the flags' t, (public.meeting_info(:'rc')->>'waiting_room') w;
reset role;
\echo === public info and guests
select 'public info shows the flags' t, public.meeting_public_info(:'rc')->>'locked' l, public.meeting_public_info(:'rc')->>'waiting_room' w;
update public.meetings set join_access = 'link', locked = true where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
set role service_role;
select 'locked: guest refused (expect error)' t; select public.meeting_guest_join(:'rc', 'Visitor One');
reset role;
update public.meetings set locked = false where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
set role service_role;
select 'unlocked: guest allowed' t, public.meeting_guest_join(:'rc', 'Visitor One')->>'title';
\echo === waiting room
select 'name too short (expect error)' t; select public.meeting_wait_check(:'rc', 'g:11111111-1111-4111-8111-111111111111', 'x');
select 'new request is pending' t, public.meeting_wait_check(:'rc', 'g:11111111-1111-4111-8111-111111111111', 'Visitor One');
select 'asking again stays pending, one row' t, public.meeting_wait_check(:'rc', 'g:11111111-1111-4111-8111-111111111111', 'Visitor One'), (select count(*) from public.meeting_admissions);
select public.meeting_wait_check(:'rc', 'u:' || :'H', 'Hana HR');
select 'host sees two waiting' t, count(*) from public.meeting_wait_list(:'rc');
select id as wid from public.meeting_wait_list(:'rc') where name = 'Visitor One' \gset
select 'admit one' t, public.meeting_wait_decide(:'rc', :'wid', true);
select 'deciding twice does nothing (expect f)' t, public.meeting_wait_decide(:'rc', :'wid', false);
select 'admitted person sees admitted' t, public.meeting_wait_check(:'rc', 'g:11111111-1111-4111-8111-111111111111', 'Visitor One');
select id as wid2 from public.meeting_wait_list(:'rc') \gset
select 'deny the other' t, public.meeting_wait_decide(:'rc', :'wid2', false);
select 'denied stays denied, cannot ask again' t, public.meeting_wait_check(:'rc', 'u:' || :'H', 'Hana HR');
select 'nobody left waiting (expect 0)' t, count(*) from public.meeting_wait_list(:'rc');
reset role;
update public.meetings set locked = true where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
set role service_role;
select 'locked: a new person cannot ask (expect error)' t; select public.meeting_wait_check(:'rc', 'g:22222222-2222-4222-8222-222222222222', 'Late Guest');
select 'locked: an earlier admitted person still reads their status' t, public.meeting_wait_check(:'rc', 'g:11111111-1111-4111-8111-111111111111', 'Visitor One');
reset role;
\echo === the table is closed to browsers (expect errors)
set role authenticated; set request.jwt.claim.sub = :'H';
select * from public.meeting_admissions;
insert into public.meeting_admissions (meeting_id, who, display_name, status) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'u:x1x', 'Hana', 'admitted');
select 'browser calling decide (expect error)' t; select public.meeting_wait_decide(:'rc', gen_random_uuid(), true);
select 'browser calling list (expect error)' t; select public.meeting_wait_list(:'rc');
