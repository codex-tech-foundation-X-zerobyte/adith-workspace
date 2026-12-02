import { anon, json, cors, limited, newToken, sha256hex, sha256b64url, UUID } from '@/lib/oauth';

export const dynamic = 'force-dynamic';
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

// Swaps a one-time code (with its PKCE proof) or a refresh token for new tokens. Only hashes are stored.
export async function POST(req: Request) {
  if (limited(`tok:${req.headers.get('x-forwarded-for') ?? 'x'}`, 60)) return json({ error: 'too_many_requests' }, 429);
  const ct = req.headers.get('content-type') ?? '';
  const p: Record<string, string> = ct.includes('json') ? Object.fromEntries(Object.entries(await req.json().catch(() => ({}))).map(([k, v]) => [k, String(v)])) : Object.fromEntries(new URLSearchParams(await req.text()));
  const client = p.client_id ?? '';
  if (!UUID.test(client)) return json({ error: 'invalid_client' }, 401);
  const access = newToken('adith_'), refresh = newToken('adr_'), common = { p_access_hash: sha256hex(access), p_prefix: access.slice(0, 8) };
  let res;
  if (p.grant_type === 'authorization_code') {
    if (!p.code || !p.redirect_uri || !VERIFIER.test(p.code_verifier ?? '')) return json({ error: 'invalid_request' }, 400);
    res = await anon().rpc('oauth_exchange_code', { p_code_hash: sha256hex(p.code), p_client: client, p_redirect: p.redirect_uri, p_challenge: sha256b64url(p.code_verifier), ...common, p_refresh_hash: sha256hex(refresh) });
  } else if (p.grant_type === 'refresh_token') {
    if (!p.refresh_token) return json({ error: 'invalid_request' }, 400);
    res = await anon().rpc('oauth_refresh_grant', { p_old_hash: sha256hex(p.refresh_token), p_client: client, ...common, p_new_refresh_hash: sha256hex(refresh) });
  } else return json({ error: 'unsupported_grant_type' }, 400);
  if (res.error || !res.data) return json({ error: 'invalid_grant' }, 400);
  const scope = (res.data as { scope: string }).scope;
  return json({ access_token: access, token_type: 'Bearer', expires_in: 3600, refresh_token: refresh, scope: scope === 'read_write' ? 'mcp:read mcp:write' : 'mcp:read' }, 200, { Pragma: 'no-cache' });
}
