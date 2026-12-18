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
select id as ch from public.channels where company_id = :'A' and name = 'general' \gset
\echo === GROUPS (S=Sam, H=Hana, W=worker are staff in A; X is staff in B; C is a client)
set role authenticated;
set request.jwt.claim.sub = :'S';
select 'client in a group (expect error)' t; select public.create_group('Bad', array[:'C'::uuid]);
select 'name too short (expect error)' t; select public.create_group('x', array[:'H'::uuid]);
select 'nobody picked (expect error)' t; select public.create_group('Team', array[]::uuid[]);
select public.create_group('Product team', array[:'H'::uuid, :'W'::uuid, :'H'::uuid]) as g \gset
select 'three members even with a duplicate pick (expect 3)' t, count(*) from public.group_members(:'g');
select 'creator sees the group in the list' t, other_name, is_group, member_count, other_id is null as no_other from public.my_conversations() where id = :'g';
set request.jwt.claim.sub = :'X';
select 'outsider cannot read members (expect 0)' t, count(*) from public.group_members(:'g');
select 'outsider cannot add themselves (expect error)' t; select public.add_group_member(:'g', :'X');
set request.jwt.claim.sub = :'S';
select 'adding a client (expect error)' t; select public.add_group_member(:'g', :'C');
select public.add_group_member(:'g', :'X');
select 'staff of another company can be added (expect 4)' t, count(*) from public.group_members(:'g');
insert into public.direct_messages (conversation_id, author_id, body) values (:'g', :'S', 'Hello team');
set request.jwt.claim.sub = :'H';
select 'member sees 1 unread in the group' t, unread, last_body from public.my_conversations() where id = :'g';
insert into public.direct_messages (conversation_id, author_id, body) values (:'g', :'H', 'Hi Sam');
select 'a direct chat still works next to groups' t, count(*) from public.my_conversations() where not is_group or is_group;
select public.start_direct(:'S') as d \gset
select 'direct chat has other person, not a group' t, other_name, is_group, member_count from public.my_conversations() where id = :'d';
set request.jwt.claim.sub = :'W';
select public.leave_group(:'g');
select 'after leaving, the member no longer sees it (expect 0)' t, count(*) from public.my_conversations() where id = :'g';
select 'and cannot post (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body) values (:'g', :'W', 'still here');

\echo === ATTACHMENTS
set request.jwt.claim.sub = :'S';
insert into public.direct_messages (conversation_id, author_id, body, attachments) values (:'g', :'S', '', jsonb_build_array(jsonb_build_object('path', :'g' || '/a1-plan.pdf', 'name', 'plan.pdf', 'size', 1200)));
select 'file-only message accepted' t, count(*) from public.direct_messages where conversation_id = :'g' and body = '';
select 'empty message with no file (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body) values (:'g', :'S', '');
select 'path inside another thread (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body, attachments) values (:'g', :'S', 'x', jsonb_build_array(jsonb_build_object('path', :'d' || '/a1-plan.pdf', 'name', 'plan.pdf', 'size', 1200)));
select 'path trick with .. (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body, attachments) values (:'g', :'S', 'x', jsonb_build_array(jsonb_build_object('path', :'g' || '/../x.pdf', 'name', 'x.pdf', 'size', 5)));
select 'file over 10 MB (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body, attachments) values (:'g', :'S', 'x', jsonb_build_array(jsonb_build_object('path', :'g' || '/big.pdf', 'name', 'big.pdf', 'size', 10485761)));
select 'six files (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body, attachments) select :'g', :'S', 'x', jsonb_agg(jsonb_build_object('path', :'g' || '/f' || i || '.pdf', 'name', 'f.pdf', 'size', 5)) from generate_series(1, 6) i;
select 'attachments is not a list (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body, attachments) values (:'g', :'S', 'x', '{"a":1}');
select 'size as text (expect error)' t; insert into public.direct_messages (conversation_id, author_id, body, attachments) values (:'g', :'S', 'x', jsonb_build_array(jsonb_build_object('path', :'g' || '/z.pdf', 'name', 'z.pdf', 'size', 'abc')));
select 'channel message with a file' t; insert into public.messages (channel_id, author_id, body, attachments) values ((:'ch')::uuid, :'S', 'See file', jsonb_build_array(jsonb_build_object('path', :'ch' || '/r1-notes.txt', 'name', 'notes.txt', 'size', 40)));

\echo === STORAGE RULES
select 'member may upload into the group folder' t; insert into storage.objects (bucket_id, name, owner_id) values ('chat-files', :'g' || '/a1-plan.pdf', :'S');
select 'staff may upload into the channel folder' t; insert into storage.objects (bucket_id, name, owner_id) values ('chat-files', :'ch' || '/r1-notes.txt', :'S');
select 'member sees the group file (expect 1)' t, count(*) from storage.objects where bucket_id = 'chat-files' and name like :'g' || '/%';
set request.jwt.claim.sub = :'W';
select 'someone who left sees nothing (expect 0)' t, count(*) from storage.objects where bucket_id = 'chat-files' and name like :'g' || '/%';
select 'and cannot upload there (expect error)' t; insert into storage.objects (bucket_id, name, owner_id) values ('chat-files', :'g' || '/w1.pdf', :'W');
set request.jwt.claim.sub = :'C';
select 'client cannot upload into the staff channel (expect error)' t; insert into storage.objects (bucket_id, name, owner_id) values ('chat-files', :'ch' || '/c1.pdf', :'C');
select 'client sees no chat files (expect 0)' t, count(*) from storage.objects where bucket_id = 'chat-files';
set request.jwt.claim.sub = :'S';
select 'a path with an extra folder (expect error)' t; insert into storage.objects (bucket_id, name, owner_id) values ('chat-files', :'g' || '/sub/a.pdf', :'S');
select 'a path that is not an id (expect error)' t; insert into storage.objects (bucket_id, name, owner_id) values ('chat-files', 'hello/a.pdf', :'S');
reset role;
select 'bucket is private with a 10 MB cap' t, public, file_size_limit from storage.buckets where id = 'chat-files';
