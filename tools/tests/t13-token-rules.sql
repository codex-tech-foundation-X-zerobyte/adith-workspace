\set ON_ERROR_STOP off
insert into auth.users (id,email) values
 ('00000000-0000-0000-0000-0000000000a1','staffA@x'),('00000000-0000-0000-0000-0000000000b1','staffB@x'),
 ('00000000-0000-0000-0000-0000000000c1','client@x'),('00000000-0000-0000-0000-0000000000f1','hq@x');
insert into profiles (id,full_name,email) select id, split_part(email,'@',1), email from auth.users on conflict do nothing;
insert into memberships (user_id,company_id,role) values
 ('00000000-0000-0000-0000-0000000000a1',(select id from companies order by slug limit 1),'member'),
 ('00000000-0000-0000-0000-0000000000b1',(select id from companies order by slug offset 1 limit 1),'member'),
 ('00000000-0000-0000-0000-0000000000c1',(select id from companies order by slug limit 1),'client');
insert into memberships (user_id,company_id,role) values ('00000000-0000-0000-0000-0000000000f1',null,'group_admin');
insert into projects (company_id,name,status) select id,'Alpha site','active' from companies order by slug limit 1;
insert into projects (company_id,name,status) select id,'Beta app','active' from companies order by slug offset 1 limit 1;
insert into tasks (project_id,title,due_date) select id,'Ship it',current_date-2 from projects where name='Alpha site';
insert into tasks (project_id,title) select id,'Secret B task' from projects where name='Beta app';
insert into approvals (company_id,title,requested_by) select company_id,'Buy laptops','00000000-0000-0000-0000-0000000000a1' from projects where name='Alpha site';
-- tokens: plain text secrets hashed the same way the app does (sha256 hex)
insert into api_tokens (user_id,name,token_hash,prefix,scope,expires_at) values
 ('00000000-0000-0000-0000-0000000000a1','A read',encode(sha256('tokA-read'::bytea),'hex'),'adith_a1','read',now()+interval '30 days'),
 ('00000000-0000-0000-0000-0000000000a1','A write',encode(sha256('tokA-write'::bytea),'hex'),'adith_a2','read_write',now()+interval '30 days'),
 ('00000000-0000-0000-0000-0000000000b1','B write',encode(sha256('tokB-write'::bytea),'hex'),'adith_b1','read_write',now()+interval '30 days'),
 ('00000000-0000-0000-0000-0000000000c1','client token',encode(sha256('tokC'::bytea),'hex'),'adith_c1','read',now()+interval '30 days'),
 ('00000000-0000-0000-0000-0000000000a1','A expired',encode(sha256('tokA-old'::bytea),'hex'),'adith_a3','read',now()-interval '1 day'),
 ('00000000-0000-0000-0000-0000000000a1','A revoked',encode(sha256('tokA-rev'::bytea),'hex'),'adith_a4','read',now()+interval '30 days'),
 ('00000000-0000-0000-0000-0000000000f1','HQ read',encode(sha256('tokHQ'::bytea),'hex'),'adith_f1','read',now()+interval '30 days');
update api_tokens set revoked_at=now() where name='A revoked';
insert into api_tokens (user_id,name,token_hash,prefix,scope,company_id,expires_at)
 select '00000000-0000-0000-0000-0000000000f1','HQ limited to B',encode(sha256('tokHQ-B'::bytea),'hex'),'adith_f2','read',id,now()+interval '30 days' from companies order by slug offset 1 limit 1;
select id as alpha from projects where name='Alpha site' \gset
select id as beta from projects where name='Beta app' \gset
select id as t_ship from tasks where title='Ship it' \gset
select id as t_secret from tasks where title='Secret B task' \gset
select slug as slug_b from companies order by slug offset 1 limit 1 \gset
select id as a_read_id from api_tokens where name='A read' \gset
grant all on all tables in schema public to authenticated; grant execute on all functions in schema public to authenticated;
set role anon;
\echo === invalid / expired / revoked / client tokens (expect 4 errors: invalid token)
select mcp_whoami('nonsense');
select mcp_whoami(encode(sha256('tokA-old'::bytea),'hex'));
select mcp_whoami(encode(sha256('tokA-rev'::bytea),'hex'));
select mcp_whoami(encode(sha256('tokC'::bytea),'hex'));
\echo === staff A sees only company A
select mcp_whoami(encode(sha256('tokA-read'::bytea),'hex'))->>'name' as who, jsonb_array_length(mcp_whoami(encode(sha256('tokA-read'::bytea),'hex'))->'companies') as companies;
select jsonb_path_query_array(mcp_projects(encode(sha256('tokA-read'::bytea),'hex')), '$[*].name') as a_projects;
select jsonb_path_query_array(mcp_tasks(encode(sha256('tokA-read'::bytea),'hex'),null,'overdue'), '$[*].title') as a_overdue;
select jsonb_array_length(mcp_approvals(encode(sha256('tokA-read'::bytea),'hex'))) as a_pending_approvals;
\echo === A cannot open B project or list B company (expect null / empty)
select mcp_project(encode(sha256('tokA-read'::bytea),'hex'),:'beta'::uuid) is null as b_project_hidden;
select jsonb_array_length(mcp_projects(encode(sha256('tokA-read'::bytea),'hex'),:'slug_b')) as b_by_slug;
\echo === read-only token cannot write (expect error)
select mcp_add_task(encode(sha256('tokA-read'::bytea),'hex'),:'alpha','Nope');
\echo === write token adds a task and completes it
select mcp_add_task(encode(sha256('tokA-write'::bytea),'hex'),:'alpha','Written by AI',current_date+3)->>'id' as t_ai \gset
select mcp_set_task_status(encode(sha256('tokA-write'::bytea),'hex'),:'t_ai'::uuid,'done')->>'status' as now_status;
\echo === A write token cannot touch B project or B task (expect errors: not found)
select mcp_add_task(encode(sha256('tokA-write'::bytea),'hex'),:'beta','Sneaky');
select mcp_set_task_status(encode(sha256('tokA-write'::bytea),'hex'),:'t_secret','done');
\echo === bad inputs (expect errors)
select mcp_add_task(encode(sha256('tokA-write'::bytea),'hex'),:'alpha','   ');
select mcp_set_task_status(encode(sha256('tokA-write'::bytea),'hex'),:'t_ship','archived');
select mcp_tasks(encode(sha256('tokA-read'::bytea),'hex'),null,'everything');
\echo === HQ sees all companies; limited HQ token sees only B
select jsonb_array_length(mcp_whoami(encode(sha256('tokHQ'::bytea),'hex'))->'companies') as hq_companies;
select jsonb_path_query_array(mcp_projects(encode(sha256('tokHQ'::bytea),'hex')), '$[*].name') as hq_projects;
select jsonb_path_query_array(mcp_projects(encode(sha256('tokHQ-B'::bytea),'hex')), '$[*].name') as hq_limited_projects;
\echo === visitors cannot read token table or call helpers directly (expect permission errors)
select count(*) from api_tokens;
select * from mcp_auth(encode(sha256('tokA-read'::bytea),'hex'));
reset role;
\echo === owner policies: another user cannot see or revoke tokens; staff creates, client cannot
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',false) \gset
select count(*) as b_sees_tokens from api_tokens;
select revoke_api_token(:'a_read_id');
insert into api_tokens (user_id,name,token_hash,prefix,scope,expires_at) values ('00000000-0000-0000-0000-0000000000b1','B own',encode(sha256('x1'::bytea),'hex'),'adith_zz','read',now()+interval '10 days');
insert into api_tokens (user_id,name,token_hash,prefix,scope,expires_at) values ('00000000-0000-0000-0000-0000000000b1','too long',encode(sha256('x2'::bytea),'hex'),'adith_zz','read',now()+interval '900 days');
insert into api_tokens (user_id,name,token_hash,prefix,scope,expires_at) values ('00000000-0000-0000-0000-0000000000a1','for someone else',encode(sha256('x3'::bytea),'hex'),'adith_zz','read',now()+interval '10 days');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false) \gset
insert into api_tokens (user_id,name,token_hash,prefix,scope,expires_at) values ('00000000-0000-0000-0000-0000000000c1','client tries',encode(sha256('x4'::bytea),'hex'),'adith_zz','read',now()+interval '10 days');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false) \gset
select revoke_api_token(:'a_read_id');
select count(*) filter (where revoked_at is not null) as a_revoked from api_tokens;
reset role;
select action, metadata->>'title' as title from audit_log where action like 'task.%by_ai' or action like 'api_token.%' order by id;
