import type { Metadata } from 'next';
import Link from 'next/link';
import AuthShell from '@/components/AuthShell';
import { sendReset } from './actions';

export const metadata: Metadata = { title: 'Forgot password' };

export default async function Forgot({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return (
    <AuthShell>
      <form action={sendReset} style={{ display: 'grid', gap: 18 }}>
        <div><div className="mono kick">Sign in</div><h1 style={{ fontSize: 32, marginTop: 10 }}>Forgot your password?</h1><p className="mut" style={{ fontSize: 15, margin: '8px 0 0' }}>Enter your work email and we will send a link to set a new one.</p></div>
        <label className="lb">Work email<input className="in" name="email" type="email" required autoComplete="email" /></label>
        {sent && <p role="status" style={{ color: 'var(--ac)', fontSize: 14, margin: 0 }}>If that email has an account, a link is on its way.</p>}
        <button className="pb pri" style={{ height: 48 }} type="submit">Send link</button>
        <Link href="/login" className="mut" style={{ fontSize: 13, textAlign: 'center' }}>Back to sign in</Link>
      </form>
    </AuthShell>
  );
}
