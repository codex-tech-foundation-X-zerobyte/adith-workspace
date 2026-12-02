'use client';
import { useEffect, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { setPassword } from './actions';

// Works with both kinds of invite link: one that already signed the person in (token_hash route) and the default Supabase link,
// which arrives with the session in the address after the # sign. The second kind is read here, in the browser.
export default function SetPasswordForm({ signedIn, error }: { signedIn: boolean; error?: string }) {
  const [ready, setReady] = useState(signedIn), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (signedIn) return;
    const h = new URLSearchParams(window.location.hash.replace(/^#/, '')), at = h.get('access_token'), rt = h.get('refresh_token');
    if (!at || !rt) { setFailed(true); return; }
    createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).auth.setSession({ access_token: at, refresh_token: rt })
      .then(({ error: e }) => { if (e) setFailed(true); else { window.history.replaceState(null, '', window.location.pathname); setReady(true); } });
  }, [signedIn]);
  const msg = error === 'short' ? 'Use at least 10 characters.' : error === 'match' ? 'The two passwords do not match.' : error === 'failed' ? 'The password could not be saved. Try the link in your email again.' : '';
  if (failed || error === 'expired') return <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>This link has expired or was already used. Ask for a new invite, or use “Forgot password” on the sign in page.</p>;
  if (!ready) return <p className="mut" style={{ margin: 0 }}>Checking your link…</p>;
  return (
    <form action={setPassword} style={{ display: 'grid', gap: 18 }}>
      <label className="lb">New password<input className="in" name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
      <label className="lb">Repeat password<input className="in" name="again" type="password" required minLength={10} autoComplete="new-password" /></label>
      {msg && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>{msg}</p>}
      <button className="pb pri" style={{ height: 48 }} type="submit">Save password and continue</button>
    </form>
  );
}
