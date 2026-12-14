'use client';
import { createAdith, finishBrowserLogin, randomToken, pkceChallenge, type AdithUser } from './adith-connect';

// Sign in with Dex for the launch waitlist/giveaway.
// Public PKCE client "adith-workspace" registered at Dex by ADITH (no secret in browser).
//
// Cold-start proofing: Dex by ADITH is on Render's free tier and sleeps when idle.
// Starting sign-in must NOT fetch discovery from the browser first (that fetch
// fails while the service wakes). Instead we build the PKCE authorize URL
// locally against the verified /auth endpoint and navigate straight there —
// the navigation itself wakes Render. Callback token/JWKS calls go through
// the same-origin /api/adith-id proxy, which retries server-side.

export type AdithSession = {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
  signedInAt: string;
  // Dex ID token, sent to the developer console API which verifies it
  // server-side against Dex JWKS. Expires with the token; sign in again after.
  idToken?: string;
  idTokenExpiresAt?: number;
};

const SESSION_KEY = 'adith-giveaway:adith-user';
const ISSUER = (process.env.NEXT_PUBLIC_ADITH_ID_ISSUER || 'https://adith-id.onrender.com').replace(/\/$/, '');
const CLIENT_ID = process.env.NEXT_PUBLIC_ADITH_ID_CLIENT_ID || 'adith-workspace';

// Browser fetch that routes Dex by ADITH calls through our same-origin proxy,
// with a couple of retries for cold starts.
const proxiedFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith(ISSUER)) return fetch(input, init);
  const path = new URL(url).pathname;
  let last: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`/api/adith-id?path=${encodeURIComponent(path)}`, init);
      if (![502, 503, 504].includes(res.status) || attempt === 2) return res;
      last = res;
    } catch (e) {
      if (attempt === 2) throw e;
    }
    await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
  }
  return last as Response;
};

export function adithClient() {
  return createAdith({
    issuer: ISSUER,
    clientId: CLIENT_ID,
    redirectUri: window.location.origin + '/giveaway/auth/callback',
    scopes: ['profile', 'email'],
    fetch: proxiedFetch,
  });
}

export async function signInWithAdith(intent?: 'console'): Promise<void> {
  try {
    if (intent) window.sessionStorage.setItem('adith_signin_intent', intent);
    else window.sessionStorage.removeItem('adith_signin_intent');
  } catch { /* private mode */ }
  const transaction = {
    state: randomToken(),
    nonce: randomToken(),
    codeVerifier: randomToken(48),
    createdAt: Date.now(),
  };
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: window.location.origin + '/giveaway/auth/callback',
    scope: 'openid profile email',
    state: transaction.state,
    nonce: transaction.nonce,
    code_challenge: await pkceChallenge(transaction.codeVerifier),
    code_challenge_method: 'S256',
  });
  window.sessionStorage.setItem('adith_tx', JSON.stringify(transaction));
  window.location.assign(`${ISSUER}/auth?${query}`);
}

export async function finishAdithSignIn(): Promise<AdithSession> {
  const { user, tokens } = await finishBrowserLogin(adithClient());
  const session: AdithSession = {
    sub: user.sub,
    name: user.name,
    email: user.email,
    picture: user.picture,
    signedInAt: new Date().toISOString(),
    idToken: tokens.idToken,
    idTokenExpiresAt: tokens.expiresAt,
  };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* private mode */ }
  return session;
}

export function loadAdithSession(): AdithSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AdithSession) : null;
  } catch { return null; }
}

export function clearAdithSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
}

export type { AdithUser };
