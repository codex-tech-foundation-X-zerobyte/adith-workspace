const crypto = require('crypto'), { execSync } = require('child_process'), B = 'http://localhost:3100';
const sha = (s, enc) => crypto.createHash('sha256').update(s).digest(enc);
const log = (t, v) => console.log(t.padEnd(46), typeof v === 'string' ? v : JSON.stringify(v));
(async () => {
  let r = await fetch(B + '/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"initialize"}' });
  log('MCP without token: status', r.status); log('  WWW-Authenticate', r.headers.get('www-authenticate'));
  r = await fetch(B + '/.well-known/oauth-protected-resource/api/mcp'); log('protected-resource metadata', await r.json());
  r = await fetch(B + '/.well-known/oauth-authorization-server'); const as = await r.json(); log('authorization-server metadata', { issuer: as.issuer, pkce: as.code_challenge_methods_supported, auth: as.token_endpoint_auth_methods_supported });
  r = await fetch(B + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }) }); const reg = await r.json(); log('register: status', r.status); log('  client', reg);
  r = await fetch(B + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Evil', redirect_uris: ['http://evil.example/cb'] }) }); log('register evil redirect: status', r.status + ' ' + JSON.stringify(await r.json()));
  // the person approves (done by the database call the consent page makes)
  const verifier = crypto.randomBytes(48).toString('base64url'), challenge = sha(verifier, 'base64url'), code = 'adc_' + crypto.randomBytes(32).toString('base64url');
  execSync(`su postgres -c "psql -q -d adith_test -c \\"set role authenticated; set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111'; select public.oauth_issue_code('${reg.client_id}','https://claude.ai/api/mcp/auth_callback','${challenge}','read',null,'${sha(code, 'hex')}');\\""`);
  const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  r = await fetch(B + '/oauth/token', form({ grant_type: 'authorization_code', code, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', client_id: reg.client_id, code_verifier: 'wrong' + verifier })); log('token with wrong verifier: status', r.status + ' ' + JSON.stringify(await r.json()));
  r = await fetch(B + '/oauth/token', form({ grant_type: 'authorization_code', code, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', client_id: reg.client_id, code_verifier: verifier })); const tok = await r.json(); log('token exchange: status', r.status); log('  token response', { ...tok, access_token: tok.access_token?.slice(0, 12) + '…', refresh_token: tok.refresh_token?.slice(0, 8) + '…' });
  r = await fetch(B + '/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.access_token }, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'whoami', arguments: {} } }) }); log('MCP with OAuth token: status', r.status); log('  reply', (await r.text()).slice(0, 220));
  r = await fetch(B + '/oauth/token', form({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: reg.client_id })); const t2 = await r.json(); log('refresh: status', r.status);
  r = await fetch(B + '/oauth/token', form({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: reg.client_id })); log('refresh reuse: status', r.status);
  r = await fetch(B + '/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.access_token }, body: '{"jsonrpc":"2.0","id":3,"method":"tools/list"}' }); log('old access token after refresh: status', r.status);
  r = await fetch(B + '/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t2.access_token }, body: '{"jsonrpc":"2.0","id":4,"method":"tools/list"}' }); const tl = await r.json(); log('new access token tools/list: status', r.status + ' tools=' + (tl.result?.tools?.length));
  r = await fetch(B + `/oauth/authorize?response_type=code&client_id=${reg.client_id}&redirect_uri=https://evil.example/x&code_challenge=${challenge}&code_challenge_method=S256`, { redirect: 'manual' }); log('authorize with unregistered redirect', r.status + ' → ' + r.headers.get('location'));
})().catch((e) => console.log('ERR', e));
