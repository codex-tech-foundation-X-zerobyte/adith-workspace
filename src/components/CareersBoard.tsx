'use client';
import { useState } from 'react';
import { answerInterview, startInterview, type AnswerResult } from '@/app/(site)/careers/actions';

export type Role = { id: string; title: string; co: string; accent: string; meta: string };
const STEPS = ['Your details', 'CV', 'Review', 'AI interview'];
type Chat = { role: 'assistant' | 'user'; text: string };
type Done = Extract<AnswerResult, { done: true }>;

// Careers board: filter pills and search, the role list, and the application panel: details, CV, review, then an AI interview.
// The application is created only if the interview score reaches the pass mark; the score is decided on the server, never here.
export default function CareersBoard({ roles, companies, initial }: { roles: Role[]; companies: { name: string; accent: string }[]; initial?: string }) {
  const [co, setCo] = useState('all'), [q, setQ] = useState(''), [sel, setSel] = useState<string | null>(roles.some((r) => r.id === initial) ? initial! : null), [step, setStep] = useState(1);
  const [f, setF] = useState({ name: '', email: '', phone: '', link: '', note: '' }), [cv, setCv] = useState<File | null>(null), [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState(false), [ref, setRef] = useState('');
  const [iv, setIv] = useState<{ id: string; token: string; total: number; pass: number; attempt: number; max: number } | null>(null), [chat, setChat] = useState<Chat[]>([]), [idx, setIdx] = useState(1), [ans, setAns] = useState(''), [res, setRes] = useState<Done | null>(null), [canRetry, setCanRetry] = useState(false);
  const list = roles.filter((r) => (co === 'all' || r.co === co) && r.title.toLowerCase().includes(q.toLowerCase()));
  const role = roles.find((r) => r.id === sel);
  const clear = () => { setIv(null); setChat([]); setIdx(1); setAns(''); setRes(null); setCanRetry(false); setRef(''); };
  const pick = (id: string) => { setSel(id); setStep(1); setCv(null); setConsent(false); setDone(false); setErr(''); clear(); };
  const reset = () => { setSel(null); setStep(1); setCv(null); setConsent(false); setDone(false); setErr(''); clear(); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const chooseFile = (file: File | undefined) => {
    if (!file) return;
    const ok = /\.(pdf|docx)$/i.test(file.name) && file.size <= 5 * 1024 * 1024;
    setErr(ok ? '' : 'The CV must be a PDF or DOCX file up to 5 MB.'); setCv(ok ? file : null);
  };
  const begin = async () => {
    if (!role) return; setBusy(true); setErr('');
    const fd = new FormData();
    fd.set('job_id', role.id); fd.set('name', f.name); fd.set('email', f.email); fd.set('phone', f.phone); fd.set('link', f.link); fd.set('note', f.note); fd.set('consent', 'yes');
    if (cv) fd.set('cv', cv);
    const r = await startInterview(fd); setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setIv({ id: r.id, token: r.token, total: r.total, pass: r.passScore, attempt: r.attempt, max: r.maxAttempts }); setChat([{ role: 'assistant', text: r.question }]); setIdx(r.index); setStep(4);
  };
  // sends an answer, or (no text) retries the step that failed
  const send = async (retry = false) => {
    if (!iv) return; const text = retry ? undefined : ans.trim();
    if (!retry && !text) return;
    setBusy(true); setErr(''); setCanRetry(false);
    if (text) { setChat((c) => [...c, { role: 'user', text }]); setAns(''); }
    const r = await answerInterview(iv.id, iv.token, text); setBusy(false);
    if (!r.ok) { setErr(r.error); setCanRetry(!!r.retry); return; }
    if (r.done) { setRes(r); setRef(r.reference ?? ''); setDone(true); return; }
    setChat((c) => [...c, { role: 'assistant', text: r.question }]); setIdx(r.index);
  };
  const canNext1 = f.name.trim().length > 0 && /.+@.+\..+/.test(f.email);
  return (
    <div className="cpg">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', paddingBottom: 22 }}>
        <button className={`pill${co === 'all' ? ' on' : ''}`} onClick={() => setCo('all')}>All companies</button>
        {companies.map((c) => <button key={c.name} className={`pill${co === c.name ? ' on' : ''}`} onClick={() => setCo(c.name)}><i className="dot" style={{ background: c.accent }} />{c.name}</button>)}
        <div style={{ flex: 1 }} />
        <input className="search" type="search" placeholder="Search roles" aria-label="Search roles" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 36, alignItems: 'flex-start', paddingBottom: 100 }}>
        <div style={{ flex: '999 1 560px', minWidth: 0 }}>
          <div className="mono" style={{ color: 'var(--mut)', padding: '0 18px 12px' }}>{list.length} open role{list.length === 1 ? '' : 's'}</div>
          {list.map((r) => (
            <button key={r.id} className={`row${sel === r.id ? ' on' : ''}`} onClick={() => pick(r.id)}>
              <span style={{ fontSize: 21, letterSpacing: '-.02em', flex: '1 1 220px' }}>{r.title}</span>
              <span className="chip" style={{ color: r.accent }}>{r.co}</span>
              <span style={{ color: 'var(--mut)', fontSize: 14 }}>{r.meta}</span>
              <span style={{ color: 'var(--ac)' }}>&rarr;</span>
            </button>))}
          {list.length === 0 && <div style={{ padding: '48px 18px', color: 'var(--mut)', borderTop: '1px solid var(--bd)' }}>No roles match. Try another company or send an open application.</div>}
        </div>
        <div style={{ flex: '1 1 380px', minWidth: 0, maxWidth: 480 }}>
          <div className="panel">
            {!role && !done && <div style={{ textAlign: 'center', padding: '40px 8px' }}><div className="mono" style={{ color: 'var(--ac)' }}>Apply</div><h3 style={{ fontSize: 24, marginTop: 14 }}>Select a role to start</h3><p style={{ color: 'var(--mut)', lineHeight: 1.55, fontSize: 15, margin: '12px 0 0' }}>Your details stay private to the hiring team of that company.</p></div>}
            {role && !done && (<div>
              <div className="mono" style={{ color: 'var(--mut)' }}>Applying for</div>
              <h3 style={{ fontSize: 24, marginTop: 8 }}>{role.title}</h3>
              <div style={{ margin: '10px 0 22px', color: 'var(--mut)', fontSize: 14 }}>{role.co} &middot; {role.meta}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6, marginBottom: 6 }}>{[1, 2, 3, 4].map((n) => <i key={n} className={`seg${step >= n ? ' on' : ''}`} />)}</div>
              <div className="mono" style={{ color: 'var(--mut)', fontSize: 11, marginBottom: 20 }}>Step {step} of 4 &middot; {STEPS[step - 1]}</div>
              {step === 1 && <div style={{ display: 'grid', gap: 16 }}>
                <label className="lb">Full name<input className="in" type="text" autoComplete="name" maxLength={120} value={f.name} onChange={set('name')} /></label>
                <label className="lb">Email<input className="in" type="email" autoComplete="email" maxLength={200} value={f.email} onChange={set('email')} /></label>
                <label className="lb">Phone<input className="in" type="tel" autoComplete="tel" maxLength={40} value={f.phone} onChange={set('phone')} /></label>
                <label className="lb">LinkedIn or portfolio link<input className="in" type="url" maxLength={300} value={f.link} onChange={set('link')} /></label>
                <button className="pb pri" style={{ height: 46 }} disabled={!canNext1} onClick={() => setStep(2)}>Continue</button></div>}
              {step === 2 && <div style={{ display: 'grid', gap: 16 }}>
                <label className="drop" style={{ display: 'block' }}>
                  <input type="file" accept=".pdf,.docx" style={{ display: 'none' }} onChange={(e) => chooseFile(e.target.files?.[0])} />
                  {cv ? <span style={{ color: 'var(--ink)' }}><span style={{ color: 'var(--ac)' }}>&#10003;</span> {cv.name} <span style={{ color: 'var(--mut)' }}>&middot; {Math.max(1, Math.round(cv.size / 1024))} KB</span></span>
                    : <span>Drop your CV here or <b style={{ color: 'var(--ac)', fontWeight: 500 }}>browse</b><br /><span style={{ fontSize: 12 }}>PDF or DOCX, up to 5 MB</span></span>}
                </label>
                <label className="lb">Cover note (optional)<textarea className="in" style={{ height: 96, padding: '12px 14px', resize: 'none' }} maxLength={4000} value={f.note} onChange={set('note')} /></label>
                <div style={{ display: 'flex', gap: 10 }}><button className="pb" style={{ height: 46 }} onClick={() => setStep(1)}>Back</button><button className="pb pri" style={{ height: 46, flex: 1 }} disabled={!cv} onClick={() => setStep(3)}>Continue</button></div></div>}
              {step === 3 && <div style={{ display: 'grid', gap: 16 }}>
                <div style={{ border: '1px solid var(--bd)', borderRadius: 12, padding: '14px 16px', fontSize: 14, display: 'grid', gap: 8, background: 'var(--bg)' }}>
                  {[['Role', role.title], ['Company', role.co], ['CV', cv?.name ?? '']].map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: 'var(--mut)' }}>{k}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}</span></div>)}</div>
                <label style={{ display: 'flex', gap: 12, fontSize: 13, lineHeight: 1.5, color: 'var(--mut)', alignItems: 'flex-start' }}><input type="checkbox" style={{ marginTop: 3, accentColor: 'var(--ac)', width: 'auto', height: 'auto' }} checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I agree to the privacy notice. I understand an AI assistant will interview me and score my answers, that my details and answers are kept by {role.co} for this application, and that my application is sent to the hiring team only if I reach the pass mark. I understand that a security cookie and a hashed network signature recognise my device, that I have a limited number of attempts, and that after the last unsuccessful attempt I may be blocked from applying through the website. I can ask the hiring team to review a block.</span></label>
                <div style={{ display: 'flex', gap: 10 }}><button className="pb" style={{ height: 46 }} onClick={() => setStep(2)}>Back</button><button className="pb pri" style={{ height: 46, flex: 1 }} disabled={!consent || busy} onClick={begin}>{busy ? 'Starting' : 'Start AI interview'}</button></div></div>}
              {step === 4 && iv && <div style={{ display: 'grid', gap: 14 }}>
                <div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>An AI assistant is interviewing you. Answer in your own words. You need a score of {iv.pass} out of 100 for your application to be submitted. This is attempt {iv.attempt} of {iv.max}. Your questions are different each time.</div>
                <div role="log" aria-live="polite" aria-label="Interview" style={{ display: 'grid', gap: 10, maxHeight: 340, overflowY: 'auto', padding: '2px 2px 2px 0' }}>
                  {chat.map((m, i) => <div key={i} style={{ justifySelf: m.role === 'user' ? 'end' : 'start', maxWidth: '92%', padding: '10px 14px', borderRadius: 14, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: m.role === 'user' ? 'var(--ac)' : 'var(--bg)', color: m.role === 'user' ? 'var(--acink)' : 'inherit', border: m.role === 'user' ? 'none' : '1px solid var(--bd)' }}>{m.text}</div>)}
                  {busy && <div style={{ justifySelf: 'start', fontSize: 13, color: 'var(--mut)' }}>{chat.filter((m) => m.role === 'user').length >= iv.total ? 'Scoring your interview…' : 'The interviewer is typing…'}</div>}
                </div>
                <div className="mono" style={{ color: 'var(--mut)', fontSize: 11 }}>Question {Math.min(idx, iv.total)} of {iv.total}</div>
                {canRetry ? <button className="pb pri" style={{ height: 46 }} disabled={busy} onClick={() => send(true)}>Try again</button> : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <label className="lb">Your answer<textarea className="in" style={{ height: 110, padding: '12px 14px', resize: 'none' }} maxLength={2000} value={ans} disabled={busy} onChange={(e) => setAns(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send(); }} /></label>
                    <button className="pb pri" style={{ height: 46 }} disabled={busy || ans.trim().length === 0} onClick={() => send()}>{busy ? 'Please wait' : idx >= iv.total ? 'Send final answer' : 'Send answer'}</button></div>)}
              </div>}
              {err && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: '14px 0 0' }}>{err}</p>}
            </div>)}
            {done && role && res && (res.passed ? <div style={{ textAlign: 'center', padding: '30px 6px' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', border: '1.5px solid var(--ac)', margin: '0 auto', display: 'grid', placeItems: 'center', animation: 'pop .5s both' }}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="var(--ac)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ck" d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
              <h3 style={{ fontSize: 26, marginTop: 22 }}>Interview passed</h3>
              <p style={{ color: 'var(--mut)', margin: '8px 0 0', fontSize: 14 }}>Your score: {res.score} / 100 (required {res.required})</p>
              {ref && <p className="mono" style={{ color: 'var(--ac)', margin: '14px 0 0', fontSize: 15, letterSpacing: '.04em' }}>Your reference: {ref}</p>}
              <p style={{ color: 'var(--mut)', lineHeight: 1.6, fontSize: 15, margin: '12px 0 24px' }}>Your application has been submitted. The hiring team of {role.co} will review it. Keep your reference to ask about its status.</p>
              <button className="pb" onClick={reset}>Apply to another role</button></div>
            : <div style={{ textAlign: 'center', padding: '30px 6px', display: 'grid', gap: 12 }}>
              <h3 style={{ fontSize: 26 }}>Not submitted this time</h3>
              <p style={{ color: 'var(--mut)', margin: 0, fontSize: 14 }}>Your score: {res.score} / 100. The score needed to submit is {res.required}, so your application was not sent.</p>
              {res.strengths.length > 0 && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}><b style={{ fontWeight: 500 }}>What went well:</b> {res.strengths.join('; ')}</p>}
              {res.gaps.length > 0 && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}><b style={{ fontWeight: 500 }}>To work on:</b> {res.gaps.join('; ')}</p>}
              {res.blocked ? <p style={{ color: 'var(--mut)', lineHeight: 1.6, fontSize: 14, margin: '4px 0 12px' }}>You have used all {res.maxAttempts} attempts, so you can no longer apply through the website. If you think this is a mistake, please contact the hiring team and they will review it.</p>
                : <p style={{ color: 'var(--mut)', lineHeight: 1.6, fontSize: 14, margin: '4px 0 12px' }}>You have {res.attemptsLeft} {res.attemptsLeft === 1 ? 'attempt' : 'attempts'} left. A new attempt has new questions, and the hiring team can read every attempt.</p>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>{!res.blocked && res.attemptsLeft > 0 && <button className="pb pri" onClick={() => { clear(); setDone(false); setStep(3); }}>Try again</button>}<button className="pb" onClick={reset}>See other roles</button></div></div>)}
          </div>
        </div>
      </div>
    </div>
  );
}
