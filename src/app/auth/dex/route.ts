import { NextRequest, NextResponse } from 'next/server';
import { DEX_CANONICAL_HOST, dexClient, dexConfigured, safeNext } from '@/lib/dex-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET /auth/dex — start Sign in with Dex for the workspace main sign-in.
// The transaction (state/nonce/PKCE verifier) rides in a short-lived
// HttpOnly cookie; Dex returns to /auth/callback on the canonical host,
// so starting from an alias host first hops to the canonical host or the
// cookie would not be there on return.
export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get('next'));
  if (req.nextUrl.host !== DEX_CANONICAL_HOST && req.nextUrl.hostname !== 'localhost') {
    const url = new URL(`https://${DEX_CANONICAL_HOST}/auth/dex`);
    if (next) url.searchParams.set('next', next);
    return NextResponse.redirect(url, { status: 303 });
  }
  if (!dexConfigured()) {
    return NextResponse.redirect(new URL('/login?dex=not_configured', req.url), { status: 303 });
  }
  try {
    const { url, transaction } = await dexClient().startLogin({
      scopes: ['profile', 'email'],
      selectAccount: true,
    });
    const res = NextResponse.redirect(url, { status: 303 });
    const cookie = {
      httpOnly: true,
      secure: req.nextUrl.protocol === 'https:',
      sameSite: 'lax' as const,
      path: '/auth',
      maxAge: 600,
    };
    res.cookies.set('dex_tx', JSON.stringify(transaction), cookie);
    if (next) res.cookies.set('dex_next', next, cookie);
    else res.cookies.set('dex_next', '', { ...cookie, maxAge: 0 });
    return res;
  } catch {
    // Dex cold start / discovery failure: honest message, password login
    // is right there on /login.
    return NextResponse.redirect(new URL('/login?dex=unreachable', req.url), { status: 303 });
  }
}
