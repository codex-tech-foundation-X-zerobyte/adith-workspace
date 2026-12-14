import { createHash, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { createAdith } from './adith-connect';
import { adminClient } from './supabase/admin';

// Server-only helpers for the ADITH developer console (beta).
// Auth: the browser signs in with Dex (OIDC PKCE, existing registered client)
// and sends the Dex ID token as a Bearer token. We verify signature, issuer,
// audience and expiry against Dex JWKS on every request. Data access uses the
// service role with explicit ownership/team checks; RLS has no public policies.

export const PLANS = [
  { id: 'free_beta', name: 'Free (Beta)', price: '₦0', mau: 1000, apps: 3, keysPerApp: 4, webhooksPerApp: 3, note: 'Everything in beta. No card. Billing not switched on yet.' },
  { id: 'pro', name: 'Pro', price: 'Coming soon', mau: 10000, apps: 10, keysPerApp: 10, webhooksPerApp: 10, note: 'For growing products. Naira billing via Paystack when it launches.' },
  { id: 'business', name: 'Business', price: 'Coming soon', mau: 100000, apps: 50, keysPerApp: 25, webhooksPerApp: 25, note: 'Higher limits, priority support and SLA.' },
] as const;
export const planFor = (id: string) => PLANS.find((p) => p.id === id) ?? PLANS[0];
export const WEBHOOK_EVENTS = ['ping', 'user.signed_up', 'user.signed_in', 'app.created', 'key.created', 'usage.limit_warning'] as const;

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const randomSecret = (prefix: string, bytes = 24) => `${prefix}${randomBytes(bytes).toString('base64url')}`;
export const signPayload = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest('hex');
export function safeEq(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export type DevUser = { sub: string; email?: string; name?: string };

export async function requireDeveloper(req: Request): Promise<DevUser> {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) throw new Error('Sign in with Dex to use the developer console.');
  const issuer = (process.env.NEXT_PUBLIC_ADITH_ID_ISSUER || 'https://adith-id.onrender.com').replace(/\/$/, '');
  const clientId = process.env.NEXT_PUBLIC_ADITH_ID_CLIENT_ID || 'adith-workspace';
  const adith = createAdith({ issuer, clientId, redirectUri: 'https://adith-workspace.vercel.app/giveaway/auth/callback' });
  let user;
  try { user = await adith.verifyIdToken(token); }
  catch { throw new Error('Your Dex session is invalid or expired. Sign in again.'); }
  const db = adminClient();
  await db.from('dev_profiles').upsert(
    { dex_sub: user.sub, email: user.email?.toLowerCase() ?? null, name: user.name ?? null, last_seen_at: new Date().toISOString() },
    { onConflict: 'dex_sub' },
  );
  // Accept pending team invites matching this verified email.
  if (user.email) {
    await db.from('dev_team_members').update({ member_sub: user.sub, status: 'active' })
      .eq('email', user.email.toLowerCase()).eq('status', 'invited');
  }
  return { sub: user.sub, email: user.email, name: user.name };
}

// Owner subs this developer can act for: themselves + teams they belong to.
export async function accessibleOwners(user: DevUser): Promise<{ ownerSub: string; role: string }[]> {
  const db = adminClient();
  const { data } = await db.from('dev_team_members').select('owner_sub, role').eq('member_sub', user.sub).eq('status', 'active');
  return [{ ownerSub: user.sub, role: 'owner' }, ...(data ?? []).map((r) => ({ ownerSub: r.owner_sub as string, role: r.role as string }))];
}

export async function audit(actorSub: string, ownerSub: string, action: string, detail?: string) {
  try { await adminClient().from('dev_audit_log').insert({ actor_sub: actorSub, owner_sub: ownerSub, action, detail: detail ?? null }); } catch { /* audit is best-effort */ }
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export const fail = (e: unknown, status = 400) => json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status);
