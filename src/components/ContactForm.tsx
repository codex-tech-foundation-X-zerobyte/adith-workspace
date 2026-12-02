'use client';
import { useState } from 'react';
import { sendMessage } from '@/app/(site)/contact/actions';

const KINDS = ['General', 'Start a project', 'Partnership', 'Press'];

// Contact board: topic pills, company pills, name, email, message, then the "Message sent" state.
export default function ContactForm({ companies }: { companies: { slug: string; name: string; accent: string }[] }) {
  const [kind, setKind] = useState(0), [co, setCo] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState(false);
  async function send(fd: FormData) {
    setBusy(true); setErr(''); fd.set('topic', KINDS[kind]); fd.set('company', co);
    const r = await sendMessage(fd); setBusy(false);
    if (r.ok) setSent(true); else setErr(r.error ?? 'Your message could not be sent.');
  }
  if (sent) return (
    <div style={{ textAlign: 'center', padding: '60px 10px' }}>
      <div style={{ width: 64, height: 64, borderRadius: '50%', border: '1.5px solid var(--ac)', margin: '0 auto', display: 'grid', placeItems: 'center', animation: 'pop .5s both' }}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="var(--ac)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ck" d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
      <h3 style={{ fontSize: 26, marginTop: 22 }}>Message sent</h3>
      <p className="mut" style={{ fontSize: 15, lineHeight: 1.6, margin: '12px 0 24px' }}>Thank you. The team will reply by email.</p>
      <button className="pb" onClick={() => setSent(false)}>Send another</button>
    </div>);
  return (
    <form action={send} style={{ display: 'grid', gap: 18 }}>
      <div className="lb">What is this about?<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{KINDS.map((k, i) => <button type="button" key={k} className={`pill${kind === i ? ' on' : ''}`} onClick={() => setKind(i)}>{k}</button>)}</div></div>
      <div className="lb">Which company?<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={`pill${co === '' ? ' on' : ''}`} onClick={() => setCo('')}><i className="dot" style={{ background: 'var(--ac)' }} />Not sure</button>
        {companies.map((c) => <button type="button" key={c.slug} className={`pill${co === c.slug ? ' on' : ''}`} onClick={() => setCo(c.slug)}><i className="dot" style={{ background: c.accent }} />{c.name}</button>)}</div></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14 }}>
        <label className="lb">Name<input className="in" name="name" type="text" autoComplete="name" required maxLength={120} /></label>
        <label className="lb">Email<input className="in" name="email" type="email" autoComplete="email" required maxLength={200} /></label></div>
      <label className="lb">Message<textarea className="in" name="message" required minLength={5} maxLength={4000} style={{ height: 130, padding: '12px 14px', resize: 'none' }} /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} />
      {err && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>{err}</p>}
      <button className="pb pri" style={{ height: 48 }} type="submit" disabled={busy}>{busy ? 'Sending' : 'Send message'}</button>
      <span className="mut" style={{ fontSize: 12, lineHeight: 1.5 }}>By sending, you agree to our privacy notice. Your message is read only by the ADITH team that handles it.</span>
    </form>);
}
