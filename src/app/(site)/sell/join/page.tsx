import type { Metadata } from 'next';
import Link from 'next/link';
import { joinAsSeller } from './actions';

export const metadata: Metadata = { title: 'Become a seller' };

export default async function Join({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <main style={{ maxWidth: 480 }}>
      <h1 style={{ fontSize: 40 }}>Become a seller</h1>
      {sp.sent ? (
        <div className="card" role="status"><strong style={{ fontWeight: 500 }}>Check your email.</strong><p className="mut" style={{ margin: '8px 0 0' }}>If the address can be used, we have sent a link to confirm it. After that, <Link href="/login" style={{ color: 'var(--ac)' }}>sign in</Link> to finish your seller application.</p></div>
      ) : (
        <form action={joinAsSeller}>
          {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.error === '1' ? 'Please enter your name, a valid email and a password of at least 10 characters.' : 'We could not create the account. Try again in a moment.'}</p>}
          <label htmlFor="name" className="mut" style={{ fontSize: 13 }}>Your name or studio</label><input id="name" name="name" required minLength={2} maxLength={80} autoComplete="name" />
          <label htmlFor="email" className="mut" style={{ fontSize: 13 }}>Email</label><input id="email" name="email" type="email" required autoComplete="email" />
          <label htmlFor="password" className="mut" style={{ fontSize: 13 }}>Password (at least 10 characters)</label><input id="password" name="password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" />
          <button className="btn pri" type="submit">Create seller account</button>
          <p className="mut" style={{ fontSize: 13 }}>Already have an account? <Link href="/login" style={{ color: 'var(--ac)' }}>Sign in</Link></p>
        </form>)}
    </main>
  );
}
