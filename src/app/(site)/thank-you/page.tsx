import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Thank you', robots: { index: false, follow: false } };
const STEPS = [{ n: '01', t: 'We review', p: 'The right team reads your message.' }, { n: '02', t: 'We reply', p: 'We reply by email.' }, { n: '03', t: 'We follow up', p: 'If needed, we will arrange a call.' }];

export default function ThankYou() {
  return (
    <div className="w"><div style={{ padding: '88px 0 110px', textAlign: 'center' }}>
      <div style={{ width: 72, height: 72, borderRadius: '50%', border: '1.5px solid var(--ac)', margin: '0 auto', display: 'grid', placeItems: 'center', animation: 'pop .5s both' }}><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--ac)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ck" d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
      <h1 className="hd" style={{ fontSize: 'clamp(40px,5.4vw,68px)', lineHeight: 1.05, marginTop: 28 }}>Thank you</h1>
      <p className="hd mut" style={{ fontSize: 19, margin: '18px auto 0', maxWidth: 480 }}>We have received your message.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 16, margin: '56px auto', maxWidth: 820, textAlign: 'left' }}>{STEPS.map((s) => <div key={s.n} className="card rv"><span className="mono kick">{s.n}</span><h3 style={{ fontSize: 20, marginTop: 18 }}>{s.t}</h3><p className="mut" style={{ fontSize: 14, margin: '8px 0 0' }}>{s.p}</p></div>)}</div>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}><Link className="btn pri" href="/">Back to home</Link><Link className="btn" href="/blog">Read our news</Link><Link className="btn" href="/careers">View careers</Link></div>
    </div></div>
  );
}
