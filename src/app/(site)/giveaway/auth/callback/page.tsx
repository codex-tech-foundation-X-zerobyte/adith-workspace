'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { finishAdithSignIn } from '@/lib/adith-id';
import { joinWaitlist } from '@/app/(site)/giveaway/actions';

// Dex by ADITH callback: verifies the sign-in (PKCE + ID token via adith-connect),
// saves the ADITH session, links it to the waitlist (join with their ADITH
// name/email — duplicate-safe) and carries local points over by keeping the
// same browser user record. Then sends them to Tasks.

export default function AdithCallbackPage() {
  const [msg, setMsg] = useState('Finishing your Dex sign-in…');
  const [failed, setFailed] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    (async () => {
      try {
        const session = await finishAdithSignIn();
        const first = (session.name || 'there').split(' ')[0];
        // Developer console sign-in reuses this registered Dex redirect.
        let intent: string | null = null;
        try { intent = sessionStorage.getItem('adith_signin_intent'); sessionStorage.removeItem('adith_signin_intent'); } catch { /* ignore */ }
        if (intent === 'console') {
          setMsg(`Welcome, ${first}! Taking you to the developer console…`);
          setTimeout(() => { window.location.href = '/console'; }, 600);
          return;
        }
        // Link to waitlist + local user so points/tasks carry over.
        try {
          const raw = localStorage.getItem('adith-giveaway:user');
          const existing = raw ? JSON.parse(raw) : null;
          if (session.email) {
            await joinWaitlist(session.name || existing?.name || 'ADITH member', session.email, existing?.phone || '');
            if (!existing) {
              localStorage.setItem('adith-giveaway:user', JSON.stringify({
                name: session.name || 'ADITH member',
                email: session.email.toLowerCase(),
                phone: '',
                joinedAt: new Date().toISOString(),
                adithSub: session.sub,
              }));
              const doneRaw = localStorage.getItem('adith-giveaway:done');
              const done = doneRaw ? JSON.parse(doneRaw) : {};
              if (!done.waitlist) {
                done.waitlist = true;
                localStorage.setItem('adith-giveaway:done', JSON.stringify(done));
                const pts = Number(localStorage.getItem('adith-giveaway:points') || '0');
                localStorage.setItem('adith-giveaway:points', JSON.stringify(pts + 100));
              }
            } else if (!existing.adithSub) {
              existing.adithSub = session.sub;
              localStorage.setItem('adith-giveaway:user', JSON.stringify(existing));
            }
          }
        } catch { /* waitlist linking is best-effort; sign-in itself succeeded */ }
        setMsg(`Welcome, ${first}! You are signed in with Dex and on the launch waitlist. Taking you to your tasks…`);
        setTimeout(() => { window.location.href = '/giveaway/tasks'; }, 1200);
      } catch (e) {
        setFailed(true);
        setMsg(e instanceof Error ? e.message : 'Sign-in did not complete. Please try again.');
      }
    })();
  }, []);

  return (
    <main className="gv">
      <section className="gv-card" style={{ maxWidth: 520, margin: '60px auto', textAlign: 'center' }}>
        <p className="gv-kicker">Sign in with Dex</p>
        <h2>{failed ? 'Sign-in needs another try' : 'Almost there'}</h2>
        <p className="mut" role="status">{msg}</p>
        {failed && (
          <div className="gv-cta">
            <Link className="btn pri" href="/giveaway/join">Back to Join</Link>
            <Link className="btn" href="/giveaway">Waitlist home</Link>
          </div>
        )}
      </section>
    </main>
  );
}
