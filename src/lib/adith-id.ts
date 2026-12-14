'use client';
import { createAdith, startBrowserLogin, finishBrowserLogin, type AdithUser } from './adith-connect';

// Sign in with ADITH for the launch waitlist/giveaway.
// Public PKCE client "adith-workspace" registered at ADITH ID (no secret in browser).
// Env overrides keep the same code working if the client is ever re-registered.

export type AdithSession = {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
  signedInAt: string;
};

const SESSION_KEY = 'adith-giveaway:adith-user';

export function adithClient() {
  return createAdith({
    issuer: process.env.NEXT_PUBLIC_ADITH_ID_ISSUER || 'https://adith-id.onrender.com',
    clientId: process.env.NEXT_PUBLIC_ADITH_ID_CLIENT_ID || 'adith-workspace',
    redirectUri: window.location.origin + '/giveaway/auth/callback',
    scopes: ['profile', 'email'],
  });
}

export async function signInWithAdith(): Promise<void> {
  await startBrowserLogin(adithClient());
}

export async function finishAdithSignIn(): Promise<AdithSession> {
  const { user } = await finishBrowserLogin(adithClient());
  const session: AdithSession = {
    sub: user.sub,
    name: user.name,
    email: user.email,
    picture: user.picture,
    signedInAt: new Date().toISOString(),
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
