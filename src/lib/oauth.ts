import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex');
export const sha256b64url = (s: string) => createHash('sha256').update(s).digest('base64url');
export const newToken = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;
export const UUID = /^[0-9a-f-]{36}$/i;
export const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

// No session: the token endpoints are called by the AI app's servers, and the database functions do the checking.
export const anon = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

export const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors, ...headers } });

// A small guard per caller (per server instance).
const hits = new Map<string, { n: number; t: number }>();
export function limited(key: string, max = 30) {
  const now = Date.now(), h = hits.get(key);
  if (!h || now - h.t > 60000) { hits.set(key, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > max;
}

export async function getClient(id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await anon().rpc('oauth_client', { p_id: id });
  const row = (data as { client_name: string; redirect_uris: string[] }[] | null)?.[0];
  return row ? { name: row.client_name, redirects: row.redirect_uris } : null;
}
