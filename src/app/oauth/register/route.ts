import { anon, json, cors, limited } from '@/lib/oauth';

export const dynamic = 'force-dynamic';
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });

// Dynamic Client Registration (RFC 7591): an AI app tells us its name and where to send people back to.
export async function POST(req: Request) {
  if (limited(`reg:${req.headers.get('x-forwarded-for') ?? 'x'}`, 20)) return json({ error: 'too_many_requests' }, 429);
  let b: { client_name?: unknown; redirect_uris?: unknown };
  try { b = await req.json(); } catch { return json({ error: 'invalid_client_metadata' }, 400); }
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
  const name = typeof b.client_name === 'string' && b.client_name.trim() ? b.client_name.trim().slice(0, 80) : 'AI app';
  const { data, error } = await anon().rpc('oauth_register', { p_name: name, p_redirects: uris });
  if (error || !data) return json({ error: error?.message.includes('redirect') ? 'invalid_redirect_uri' : 'invalid_client_metadata' }, 400);
  return json({ client_id: data, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }, 201);
}
