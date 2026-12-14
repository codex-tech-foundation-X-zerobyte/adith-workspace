\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set S '11111111-1111-4111-8111-111111111111'
\set C '22222222-2222-4222-8222-222222222222'
\set X '88888888-8888-4888-8888-888888888883'
insert into auth.users (id,email) values (:'S','staff@x.test'),(:'C','client@x.test'),(:'X','other@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A'),('aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb','99999999-9999-4999-8999-999999999999','co-b','Company B') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'S',:'A','member'),(:'C',:'A','client'),(:'X','aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb','member') on conflict do nothing;
delete from public.meetings where title like 'G-%';
insert into public.meetings (company_id, title, starts_at, duration_min, created_by) values (:'A','G-staff', now(), 60, :'S'),(:'A','G-later', now()+interval '3 hours', 60, :'S');
select room_code as c1 from public.meetings where title='G-staff' \gset
select room_code as c2 from public.meetings where title='G-later' \gset
set role anon;
select 'public info: guests not allowed yet' t, public.meeting_public_info(:'c1')->>'guests_allowed' g, public.meeting_public_info(:'c1')->>'open' o;
select 'unknown code gives nothing' t, public.meeting_public_info('0000-0000-0000-0000') is null nothing;
select 'anon cannot add a guest (expect error)' t; select public.meeting_guest_join(:'c1','Visitor');
reset role; set role service_role;
select 'guest on a staff-only meeting (expect error)' t; select public.meeting_guest_join(:'c1','Visitor');
reset role; update public.meetings set join_access='link' where title in ('G-staff','G-later'); set role service_role;
select 'guest joins and is recorded' t, public.meeting_guest_join(:'c1','Visitor One')->>'title' title;
select 'one letter name (expect error)' t; select public.meeting_guest_join(:'c1','V');
select 'not open for 3 more hours (expect error)' t; select public.meeting_guest_join(:'c2','Early Bird');
reset role; select 'attendance row exists' t, count(*) from public.meeting_guests;
update public.meetings set ended_at = now() where title='G-staff'; set role service_role;
select 'ended meeting (expect error)' t; select public.meeting_guest_join(:'c1','Late Guest');
reset role; update public.meetings set ended_at = null where title='G-staff';
set role authenticated; set request.jwt.claim.sub = :'C';
select 'client with an account joins a link meeting' t, public.meeting_info(:'c1')->>'title' title;
set request.jwt.claim.sub = :'X';
select 'staff of another company joins a link meeting' t, public.meeting_info(:'c1')->>'title' title;
select 'staff of another company reads guest list (expect 0)' t, count(*) from public.meeting_guests;
set request.jwt.claim.sub = :'S';
select 'host reads the guest list (expect 1)' t, count(*) from public.meeting_guests;
select 'host cannot write the guest list (expect error)' t; insert into public.meeting_guests (meeting_id, display_name) select id, 'Fake' from public.meetings limit 1;
reset role; update public.meetings set join_access='staff' where title='G-staff'; set role authenticated; set request.jwt.claim.sub = :'C';
select 'back to staff only: client blocked (expect error)' t; select public.meeting_info(:'c1');
