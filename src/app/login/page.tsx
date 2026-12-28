import type { Metadata } from 'next';
import Link from 'next/link';
import AuthShell from '@/components/AuthShell';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { login } from './actions';

const MEET = /^\/meet\/[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i;
export const metadata: Metadata = { title: 'Sign in' };

// Sign in board, first step: welcome, work email, password, Continue. Two step verification and company sign in are not set up yet, so those parts of the design are not shown.
const DEX_MESSAGES: Record<string, string> = {
  cancelled: 'Dex sign-in was cancelled. You can try again, or sign in with your password below.',
  restricted: 'Your Dex account does not meet this workspace\u2019s access rules. Sign in with your password below, or contact IT.',
  expired: 'That Dex sign-in link expired. Start again with the Sign in with Dex button.',
  email_unverified: 'Your Dex email is not verified yet. Verify it in Dex first, or sign in with your password below.',
  no_access: 'That Dex account is not linked to a workspace account. Access is by invitation — sign in with your workspace email and password, or contact IT.',
  linked_elsewhere: 'That email is already linked to a different Dex account. Sign in with your password below, or contact IT.',
  not_configured: 'Sign in with Dex is not configured on the server yet. Sign in with your password below.',
  unreachable: 'Dex could not be reached just now. Try again in a moment, or sign in with your password below.',
  failed: 'Dex sign-in did not finish. Try again, or sign in with your password below.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; dex?: string }> }) {
  const { error, next, dex } = await searchParams;
  const dexMessage = dex ? DEX_MESSAGES[dex] : undefined;
  const dexHref = `/auth/dex${next?.startsWith('/oauth/authorize?') || (next && MEET.test(next)) ? `?next=${encodeURIComponent(next)}` : ''}`;
  // Remembered device: a member who is still signed in never sees the
  // sign-in form again. Straight to HQ (founders) or their dashboard via
  // /workspace; sign-out is the only way back to this form.
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (user) redirect(next?.startsWith('/oauth/authorize?') || (next && MEET.test(next)) ? next : '/workspace');
  return (
    <AuthShell>
      <form action={login} style={{ display: 'grid', gap: 18 }}>
        {(next?.startsWith('/oauth/authorize?') || (next && MEET.test(next))) && <input type="hidden" name="next" value={next} />}
        <div><div className="mono kick">Sign in</div><h1 style={{ fontSize: 32, marginTop: 10 }}>Welcome back</h1><p className="mut" style={{ fontSize: 15, margin: '8px 0 0' }}>Sign in with your email, your worker ID or your client ID.</p></div>
        <label className="lb">Email, worker ID or client ID<input className="in" id="identifier" name="identifier" type="text" required autoComplete="username" placeholder="you@company.com, SEPHRY-XXXXXX or SEPHRY-CLI-XXXXXX" /></label>
        <label className="lb">Password<input className="in" id="password" name="password" type="password" required autoComplete="current-password" /></label>
        <Link href="/auth/forgot" className="mut" style={{ fontSize: 13, justifySelf: 'start' }}>Forgot password?</Link>
        {error && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>That sign-in did not work. Check your email or ID and password, then try again.</p>}
        <button className="pb pri" style={{ height: 48 }} type="submit">Continue</button>
        <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1, height: 1, background: 'var(--line, rgba(128,128,128,.35))' }} />
          <span className="mut" style={{ fontSize: 12 }}>or</span>
          <span style={{ flex: 1, height: 1, background: 'var(--line, rgba(128,128,128,.35))' }} />
        </div>
        {dexMessage && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>{dexMessage}</p>}
        <a href={dexHref} style={{ height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: '#111', color: '#fff', borderRadius: 10, fontWeight: 600, fontSize: 15, textDecoration: 'none' }}>
          <span aria-hidden="true" style={{ fontWeight: 800 }}>D</span>Sign in with Dex
        </a>
        <span className="mut" style={{ fontSize: 13, textAlign: 'center' }}>Access is by invitation. Need help? <Link href="/contact" style={{ color: 'var(--ac)' }}>Contact IT</Link></span>
      </form>
    </AuthShell>
  );
}
