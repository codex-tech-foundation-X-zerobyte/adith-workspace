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
set role authenticated;
\echo === DIRECT MESSAGES
set request.jwt.claim.sub = :'S';
select 'client cannot be messaged (expect error)' t; select public.start_direct(:'C');
select 'cannot message yourself (expect error)' t; select public.start_direct(:'S');
select public.start_direct(:'H') as c1 \gset
select 'second call finds the same thread' t, public.start_direct(:'H') = :'c1'::uuid same;
set request.jwt.claim.sub = :'H';
select 'other side opens the same thread' t, public.start_direct(:'S') = :'c1'::uuid same;
set request.jwt.claim.sub = :'S';
insert into public.direct_messages (conversation_id, author_id, body) values (:'c1', :'S', 'Hello Hana');
select 'post as someone else (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body) values (:'c1', :'H', 'spoof');
select 'empty body (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body) values (:'c1', :'S', '');
select 'edit message blocked (expect 0 rows changed)' t; update public.direct_messages set body = 'edited' where conversation_id = :'c1';
set request.jwt.claim.sub = :'H';
select 'recipient reads' t, count(*) from public.direct_messages where conversation_id = :'c1';
select 'recipient sees 1 unread from Sam' t, other_name, unread from public.my_conversations();
select public.mark_conversation_read(:'c1');
select 'unread cleared' t, unread from public.my_conversations();
set request.jwt.claim.sub = :'W';
select 'third person reads nothing (expect 0)' t, count(*) from public.direct_messages;
select 'third person posts into it (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body) values (:'c1', :'W', 'sneaky');
select 'third person lists no threads (expect 0)' t, count(*) from public.my_conversations();
set request.jwt.claim.sub = :'C';
select 'client directory is empty (expect 0)' t, count(*) from public.message_directory();
select 'client cannot post (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body) values (:'c1', :'C', 'hi');
set request.jwt.claim.sub = :'HQ';
select 'HQ can message staff in any company' t, public.start_direct(:'X') is not null ok;
select 'directory lists staff, not me, not clients' t, count(*) from public.message_directory();
select 'directory has no email' t, (select string_agg(name, ',') from public.message_directory()) like '%@%' leaks;
select 'HQ cannot read others threads (expect 0)' t, count(*) from public.direct_messages;
\echo === MEETING ROOMS
reset role; set role authenticated; set request.jwt.claim.sub = :'S';
insert into public.meetings (company_id, title, starts_at, duration_min, created_by, room_code, signal_key) values (:'A','Weekly sync', now(), 60, :'S', 'guessme', '00000000-0000-4000-8000-000000000000');
reset role; select 'link and key are made by the database, not chosen' t, room_code <> 'guessme' ok, room_code ~ '^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$' format, signal_key <> '00000000-0000-4000-8000-000000000000' key_ok from public.meetings where title='Weekly sync';
select room_code as code from public.meetings where title='Weekly sync' \gset
set role authenticated; set request.jwt.claim.sub = :'H';
select 'colleague joins' t, (public.join_meeting(:'code')->>'title') title, (public.join_meeting(:'code')->>'is_host') host, public.join_meeting(:'code') ? 'signal_key' has_key;
set request.jwt.claim.sub = :'S';
select 'creator is host' t, public.join_meeting(upper(:'code'))->>'is_host' host;
set request.jwt.claim.sub = :'X';
select 'other company cannot join (expect error)' t; select public.join_meeting(:'code');
set request.jwt.claim.sub = :'C';
select 'client cannot join a staff meeting (expect error)' t; select public.join_meeting(:'code');
select 'guessing a code (expect error)' t; select public.join_meeting('0000-0000-0000-0000');
set request.jwt.claim.sub = :'S';
update public.meetings set join_access = 'signed_in', room_code = 'hacked' where title='Weekly sync';
select 'host opens it to people with the link; code unchanged' t, join_access, room_code = :'code' same_code from public.meetings where title='Weekly sync';
set request.jwt.claim.sub = :'C';
select 'client now joins with the link' t, public.join_meeting(:'code')->>'title' title;
select 'names only for people in' t, count(*) from public.meeting_names(:'code', array[:'S'::uuid, :'H'::uuid]);
reset role; set role anon; select 'visitor not signed in (expect error)' t; select public.join_meeting(:'code');
set role authenticated; set request.jwt.claim.sub = :'X';
set request.jwt.claim.sub = :'H';
select 'colleague cannot end it (expect error)' t; select public.end_meeting(:'code');
select 'colleague cannot reset link (expect error)' t; select public.reset_meeting_link((select id from public.meetings where title='Weekly sync'));
set request.jwt.claim.sub = :'S';
select public.reset_meeting_link((select id from public.meetings where title='Weekly sync')) as newcode \gset
select 'host resets link' t, :'newcode' <> :'code' changed;
set request.jwt.claim.sub = :'C';
select 'old link no longer works (expect error)' t; select public.join_meeting(:'code');
set request.jwt.claim.sub = :'S';
select 'new link works' t, public.join_meeting(:'newcode')->>'title' title;
select public.end_meeting(:'newcode');
select 'ended meeting (expect error)' t; select public.join_meeting(:'newcode');
select 'host cannot reopen by writing the table' t; update public.meetings set ended_at = null where title='Weekly sync';
select 'still ended (expect error)' t; select public.join_meeting(:'newcode');
\echo === SCHEDULED FOR LATER
insert into public.meetings (company_id, title, starts_at, duration_min, created_by) values (:'A','Board', now() + interval '3 hours', 60, :'S');
reset role; select room_code as later from public.meetings where title='Board' \gset
set role authenticated; set request.jwt.claim.sub = :'H';
select 'not open yet (expect error)' t; select public.join_meeting(:'later');
reset role; update public.meetings set starts_at = now() + interval '20 minutes' where title='Board';
set role authenticated; set request.jwt.claim.sub = :'H';
select 'opens 30 minutes before' t, public.join_meeting(:'later')->>'title' title;
reset role; update public.meetings set starts_at = now() - interval '2 days' where title='Board';
set role authenticated; set request.jwt.claim.sub = :'H';
select 'long over (expect error)' t; select public.join_meeting(:'later');
\echo === AUDIT
reset role; select 'join and end are audited' t, action, count(*) from public.audit_log where action like 'meeting.%' and action in ('meeting.joined','meeting.ended','meeting.link_reset') group by action order by action;
