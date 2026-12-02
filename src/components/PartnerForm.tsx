'use client';
import { useState } from 'react';
import { sendMessage } from '@/app/(site)/contact/actions';

const TYPES = ['Technology', 'Client', 'Community'];

// Partnership inquiry. It is stored as a contact message with the topic Partnership.
export default function PartnerForm() {
  const [k, setK] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState(false);
  async function send(fd: FormData) {
    setBusy(true); setErr('');
    const org = String(fd.get('org') ?? '').trim(), msg = String(fd.get('msg') ?? '').trim();
    fd.set('topic', 'Partnership'); fd.set('message', `Organisation: ${org}\nPartnership type: ${TYPES[k]}\n\n${msg}`);
    const r = await sendMessage(fd); setBusy(false);
    if (r.ok) setSent(true); else setErr(r.error ?? 'Your inquiry could not be sent.');
  }
  if (sent) return <div style={{ textAlign: 'center', padding: '50px 10px' }}><h3 style={{ fontSize: 26 }}>Inquiry sent</h3><p className="mut" style={{ fontSize: 15, lineHeight: 1.6, margin: '12px 0 24px' }}>Thank you. Our team will reply by email.</p><button className="pb" onClick={() => setSent(false)}>Send another</button></div>;
  return (
    <form action={send} style={{ display: 'grid', gap: 18 }}>
      <label className="lb">Name<input className="in" name="name" required maxLength={120} autoComplete="name" /></label>
      <label className="lb">Organisation<input className="in" name="org" required maxLength={160} autoComplete="organization" /></label>
      <label className="lb">Work email<input className="in" name="email" type="email" required maxLength={200} autoComplete="email" /></label>
      <div className="lb">Partnership type<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{TYPES.map((t, i) => <button type="button" key={t} className={`pill${k === i ? ' on' : ''}`} onClick={() => setK(i)}>{t}</button>)}</div></div>
      <label className="lb">How would we work together?<textarea className="in" name="msg" required minLength={5} maxLength={3500} style={{ height: 110, padding: '12px 14px', resize: 'none' }} /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} />
      {err && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>{err}</p>}
      <button className="pb pri" style={{ height: 48 }} type="submit" disabled={busy}>{busy ? 'Sending' : 'Send partnership inquiry'}</button>
    </form>);
}
