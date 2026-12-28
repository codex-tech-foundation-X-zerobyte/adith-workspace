import 'server-only';
import { createDexClient } from '@adithid/dex-client';

// Sign in with Dex for the ADITH Workspace main sign-in (team office).
//
// This is the console-registered confidential client for ADITH Workspace
// (DEX_CLIENT_ID / DEX_CLIENT_SECRET, server env only). It is separate
// from the first-party public PKCE client "adith-workspace" that the
// launch giveaway uses (src/lib/adith-id.ts) — that client and its
// /giveaway/auth/callback redirects are untouched.
//
// Registered redirect: https://adith-workspace.vercel.app/auth/callback
// (plus the same-host giveaway callback). The console client deliberately
// keeps redirects on the one host: pairwise subjects with redirects on
// several hosts need a sector_identifier_uri, which made Dex reject the
// earlier two-host registration. The *-kremz.vercel.app alias keeps
// working for the giveaway through the first-party client; main sign-in
// always runs on the canonical host (see /auth/dex).
//
// Dex only authenticates. Workspace access is still invitation-only:
// the callback signs in only an email that already has a workspace
// account, and memberships/grants decide what they can see. Login alone
// grants nothing and no account is created from Dex.

export const DEX_ISSUER = (process.env.DEX_ISSUER || 'https://adith-id.onrender.com').replace(/\/$/, '');
export const DEX_CLIENT_ID = process.env.DEX_CLIENT_ID || 'adith_zucyzktbxurensjt';
export const DEX_REDIRECT_URI =
  process.env.DEX_REDIRECT_URI || 'https://adith-workspace.vercel.app/auth/callback';
export const DEX_CANONICAL_HOST = new URL(DEX_REDIRECT_URI).host;

export function dexConfigured(): boolean {
  return Boolean(process.env.DEX_CLIENT_SECRET);
}

export function dexClient() {
  return createDexClient({
    issuer: DEX_ISSUER,
    clientId: DEX_CLIENT_ID,
    clientSecret: process.env.DEX_CLIENT_SECRET || '',
    redirectUri: DEX_REDIRECT_URI,
  });
}

/** Only the same return targets the password login allows. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next) return null;
  if (next.startsWith('/oauth/authorize?')) return next;
  if (/^\/meet\/[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i.test(next)) return next;
  return null;
}

/**
 * Best-effort MAU/usage event to the ADITH developer console with this
 * app's console API key (ADITH_API_KEY, events:write). Never blocks or
 * fails sign-in.
 */
export async function reportDexSignIn(userRef: string): Promise<void> {
  const key = process.env.ADITH_API_KEY;
  if (!key) return;
  const base = (process.env.ADITH_CONSOLE_URL || 'https://adith-console-kremz.vercel.app').replace(/\/$/, '');
  try {
    await fetch(`${base}/api/v1/events`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        event: 'user.signed_in',
        user_ref: userRef,
        metadata: { surface: 'adith-workspace', method: 'dex' },
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch { /* metering only */ }
}
