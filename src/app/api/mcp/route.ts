import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { handleMessage, type Call } from '@/lib/mcp';
import { siteOrigin } from '@/lib/origin';

export const dynamic = 'force-dynamic';
const TOKEN = /^Bearer (adith_[A-Za-z0-9_-]{20,100})$/;
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

// A small guard per token (per server instance): 120 requests a minute.
const hits = new Map<string, { n: number; t: number }>();
function limited(key: string) {
  const now = Date.now(), h = hits.get(key);
  if (!h || now - h.t > 60000) { hits.set(key, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > 120;
}

export async function POST(req: Request) {
  // The protocol asks servers to check the Origin header, so a web page cannot talk to this endpoint from a visitor's browser.
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Origin not allowed' } }, 403);

  // a 401 carries the address of the sign-in details, which is how AI apps find out they should send people to sign in
  const challenge = `Bearer resource_metadata="${await siteOrigin()}/.well-known/oauth-protected-resource/api/mcp"`;
  const m = TOKEN.exec(req.headers.get('authorization') ?? '');
  if (!m) return json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Send your access token as: Authorization: Bearer adith_...' } }, 401, { 'WWW-Authenticate': challenge });
  const hash = createHash('sha256').update(m[1]).digest('hex');
  if (limited(hash)) return json({ jsonrpc: '2.0', id: null, error: { code: -32002, message: 'Too many requests. Wait a minute.' } }, 429, { 'Retry-After': '60' });

  const raw = await req.text();
  if (raw.length > 100_000) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }

  // No session cookies are involved: the database checks the token itself.
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const call: Call = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); return { data, error: error ? { message: error.message } : null }; };

  const who = await call('mcp_whoami', { p_hash: hash });
  if (who.error) {
    const bad = who.error.message.includes('invalid token');
    return json({ jsonrpc: '2.0', id: null, error: { code: bad ? -32001 : -32603, message: bad ? 'This token is not valid, has expired or was revoked.' : 'Service unavailable' } }, bad ? 401 : 503, bad ? { 'WWW-Authenticate': `${challenge}, error="invalid_token"` } : {});
  }
  const access = (who.data as { access?: string })?.access === 'read_write' ? 'read_write' : 'read';
  const out = await handleMessage(body, { hash, access, call });
  return out === null ? new Response(null, { status: 202 }) : json(out);
}

// This server answers single requests only, so there is no stream to open or session to close.
const notAllowed = () => new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
export const GET = notAllowed;
export const DELETE = notAllowed;
