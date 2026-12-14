import { NextRequest, NextResponse } from 'next/server';

// Same-origin proxy for Dex by ADITH browser calls (discovery, token, JWKS).
// Dex by ADITH runs on Render's free tier and cold-starts after idle; a direct
// cross-origin browser fetch can fail while it wakes. Proxying server-side
// (with a long timeout + retries) makes sign-in survive cold starts.
// Public PKCE client: no secret passes through here.

const ISSUER = (process.env.NEXT_PUBLIC_ADITH_ID_ISSUER || 'https://adith-id.onrender.com').replace(/\/$/, '');
const ALLOWED = new Set(['/.well-known/openid-configuration', '/token', '/jwks', '/me']);

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function proxy(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('path') || '';
  if (!ALLOWED.has(path)) return NextResponse.json({ error: 'not_allowed' }, { status: 400 });

  const body = req.method === 'POST' ? await req.text() : undefined;
  const headers: Record<string, string> = { accept: 'application/json' };
  const ct = req.headers.get('content-type');
  if (ct) headers['content-type'] = ct;
  const auth = req.headers.get('authorization');
  if (auth) headers.authorization = auth;

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(ISSUER + path, {
        method: req.method,
        headers,
        body,
        cache: 'no-store',
        signal: AbortSignal.timeout(55_000),
      });
      const text = await res.text();
      // Render cold start can answer 502/503/504 while waking: retry those.
      if ([502, 503, 504].includes(res.status) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
        continue;
      }
      return new NextResponse(text, {
        status: res.status,
        headers: { 'content-type': res.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' },
      });
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
    }
  }
  console.error('adith-id proxy failed', path, lastError instanceof Error ? lastError.message : lastError);
  return NextResponse.json({ error: 'adith_id_unreachable' }, { status: 502 });
}

export const GET = proxy;
export const POST = proxy;
