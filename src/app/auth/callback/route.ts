import { NextRequest, NextResponse } from 'next/server';
import { dexClient, dexConfigured, reportDexSignIn, safeNext } from '@/lib/dex-server';
import { adminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET /auth/callback — Dex returns here after Sign in with Dex.
// The code exchange + ID-token verification run server-side with the
// confidential console client secret (@adithid/dex-client). Then:
//   - the Dex email must be verified,
//   - it must already belong to a workspace account (invitation-only:
//     no account is created here, memberships still decide access),
//   - the Dex subject is pinned to that account on first Dex sign-in;
//     a different Dex subject for the same email is refused.
// A one-time magic-link token then starts the normal Supabase session,
// exactly like password sign-in from then on.

function fail(req: NextRequest, reason: string) {
  const res = NextResponse.redirect(new URL(`/login?dex=${reason}`, req.url), { status: 303 });
  res.cookies.set('dex_tx', '', { path: '/auth', maxAge: 0 });
  res.cookies.set('dex_next', '', { path: '/auth', maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  if (!dexConfigured()) return fail(req, 'not_configured');
  const dexError = req.nextUrl.searchParams.get('error');
  if (dexError) {
    return fail(req, dexError === 'access_denied' ? 'cancelled'
      : dexError === 'age_restricted' || dexError === 'access_restricted' ? 'restricted'
      : 'failed');
  }
  const rawTx = req.cookies.get('dex_tx')?.value;
  if (!rawTx) return fail(req, 'expired');
  let transaction: Parameters<ReturnType<typeof dexClient>['finishLogin']>[0];
  try { transaction = JSON.parse(rawTx); } catch { return fail(req, 'expired'); }
  const next = safeNext(req.cookies.get('dex_next')?.value);

  let identity;
  try {
    ({ identity } = await dexClient().finishLogin(transaction, req.url));
  } catch {
    return fail(req, 'failed');
  }
  const email = (identity.email || '').trim().toLowerCase();
  if (!email || identity.emailVerified !== true) return fail(req, 'email_unverified');

  let admin: ReturnType<typeof adminClient>;
  try { admin = adminClient(); } catch { return fail(req, 'failed'); }

  const { data: profile } = await admin
    .from('profiles').select('id, email').ilike('email', email).maybeSingle();
  if (!profile?.id) return fail(req, 'no_access');

  const { data: authUser } = await admin.auth.admin.getUserById(profile.id);
  const user = authUser?.user;
  if (!user || (user.email || '').toLowerCase() !== email) return fail(req, 'no_access');
  const pinned = (user.app_metadata as Record<string, unknown> | undefined)?.dex_sub;
  if (pinned && pinned !== identity.sub) return fail(req, 'linked_elsewhere');
  if (!pinned) {
    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...(user.app_metadata || {}), dex_sub: identity.sub },
    }).catch(() => null);
  }

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return fail(req, 'failed');

  const supabase = await createClient();
  const { error: otpError } = await supabase.auth.verifyOtp({
    type: 'magiclink',
    token_hash: tokenHash,
  });
  if (otpError) return fail(req, 'failed');

  await reportDexSignIn(user.id);
  const res = NextResponse.redirect(new URL(next || '/workspace', req.url), { status: 303 });
  res.cookies.set('dex_tx', '', { path: '/auth', maxAge: 0 });
  res.cookies.set('dex_next', '', { path: '/auth', maxAge: 0 });
  return res;
}
