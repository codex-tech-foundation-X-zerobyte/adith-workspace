\set ON_ERROR_STOP off
insert into auth.users (id, email) values ('11111111-1111-4111-8111-111111111111','staff@x.test'),('22222222-2222-4222-8222-222222222222','client@x.test'),('33333333-3333-4333-8333-333333333333','hq@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','99999999-9999-4999-8999-999999999999','co-a','Company A') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','member'),('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','client'),('33333333-3333-4333-8333-333333333333',null,'group_admin');
\echo === OAUTH
set role anon;
select 'bad redirect (expect error)' as t; select public.oauth_register('Evil', array['http://evil.example/cb']);
select 'good register' as t; select public.oauth_register('Claude', array['https://claude.ai/api/mcp/auth_callback']) as cid \gset
select :'cid' as client;
reset role;
\set chal 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
\set code_hash `echo -n code1 | sha256sum | cut -d' ' -f1`
\set acc_hash `echo -n adith_access1 | sha256sum | cut -d' ' -f1`
\set ref_hash `echo -n adr_refresh1 | sha256sum | cut -d' ' -f1`
select 'client-role user cannot issue code (expect error)' as t;
set role authenticated; set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select public.oauth_issue_code(:'cid', 'https://claude.ai/api/mcp/auth_callback', :'chal', 'read', null, :'code_hash');
select 'staff issues code' as t;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.oauth_issue_code(:'cid', 'https://claude.ai/api/mcp/auth_callback', :'chal', 'read', null, :'code_hash');
select 'unregistered redirect (expect error)' as t;
select public.oauth_issue_code(:'cid', 'https://evil.example/cb', :'chal', 'read', null, 'aa'||repeat('0',62));
reset role;
set role anon;
select 'wrong challenge (expect error)' as t;
select public.oauth_exchange_code(:'code_hash', :'cid', 'https://claude.ai/api/mcp/auth_callback', 'WRONGwrongWRONGwrongWRONGwrongWRONGwrong123', :'acc_hash', 'adith_ac', :'ref_hash');
select 'exchange ok' as t;
select public.oauth_exchange_code(:'code_hash', :'cid', 'https://claude.ai/api/mcp/auth_callback', :'chal', :'acc_hash', 'adith_ac', :'ref_hash');
select 'code reuse (expect error)' as t;
select public.oauth_exchange_code(:'code_hash', :'cid', 'https://claude.ai/api/mcp/auth_callback', :'chal', :'acc_hash', 'adith_ac', :'ref_hash');
select 'MCP whoami with the OAuth token' as t;
select public.mcp_whoami(:'acc_hash');
reset role;
\set acc2 `echo -n adith_access2 | sha256sum | cut -d' ' -f1`
\set ref2 `echo -n adr_refresh2 | sha256sum | cut -d' ' -f1`
set role anon;
select 'refresh ok' as t; select public.oauth_refresh_grant(:'ref_hash', :'cid', :'acc2', 'adith_a2', :'ref2');
select 'refresh reuse (expect error)' as t; select public.oauth_refresh_grant(:'ref_hash', :'cid', :'acc2', 'adith_a2', :'ref2');
select 'old access token now revoked (expect error)' as t; select public.mcp_whoami(:'acc_hash');
reset role;
select 'live oauth tokens' as t, count(*) from public.api_tokens where kind='oauth' and revoked_at is null;
set role authenticated; set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select 'user revokes connected app' as t; select public.revoke_api_token(id) from public.api_tokens where kind='oauth' and revoked_at is null;
reset role; set role anon;
select 'refresh after revoke (expect error)' as t; select public.oauth_refresh_grant(:'ref2', :'cid', :'acc_hash', 'adith_ac', :'ref_hash');
select 'user cannot create oauth-kind token directly (expect error)' as t;
reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
insert into public.api_tokens (user_id,name,token_hash,prefix,scope,expires_at,kind) values ('11111111-1111-4111-8111-111111111111','x',repeat('a',64),'adith_zz','read',now()+interval '1 day','oauth');
