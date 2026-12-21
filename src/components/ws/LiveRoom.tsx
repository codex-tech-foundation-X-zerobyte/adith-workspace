'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RichText } from '@/components/Markdown';
import { createBrowserClient } from '@supabase/ssr';
import { endSession, inviteClientToSession, removeClientFromSession } from '@/app/hq/presentations/actions';

type Slide = { title: string; subtitle: string };
export type RoomState = { tab: 'slides' | 'dashboard' | 'browser' | 'console' | 'cinema'; n: number; slides: Slide[]; url: string; lines: string[]; video?: string; playing?: boolean };
type Bar = { name: string; pct: number; color: string };
const TABS = [['slides', 'Slides'], ['dashboard', 'Dashboard'], ['browser', 'Browser'], ['console', 'Console'], ['cinema', 'Cinema']] as const;
const safeUrl = (u: string) => /^https:\/\/[^\s]+$/.test(u) ? u : '';

// The live stage (design view 14). The presenter changes the state; everyone else receives it as it changes. Viewers cannot drive.
export default function LiveRoom({ id, title, presenterName, isPresenter, me, initial, ended: endedAtLoad, bars, notes, goLiveHref, companyClients, backPath }: {
  id: string; title: string; presenterName: string; isPresenter: boolean; me: { id: string; name: string }; initial: RoomState; ended: boolean; bars: Bar[]; notes: string[]; goLiveHref?: string;
  companyClients?: { userId: string; name: string; invited: boolean }[]; backPath?: string;
}) {
  const [st, setSt] = useState<RoomState>(initial), [ended, setEnded] = useState(endedAtLoad), [people, setPeople] = useState<string[]>([]), [url, setUrl] = useState(initial.url), [line, setLine] = useState(''), [video, setVideo] = useState(initial.video ?? ''), [question, setQuestion] = useState(''), [questions, setQuestions] = useState<{ name: string; text: string }[]>([]);
  const sb = useRef<ReturnType<typeof createBrowserClient> | null>(null), chRef = useRef<ReturnType<ReturnType<typeof createBrowserClient>['channel']> | null>(null), version = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null), stage = useRef<HTMLDivElement>(null);
  const live = !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  useEffect(() => {
    if (!live) return;
    const c = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!); sb.current = c;
    const ch = c.channel(`pres:${id}`, { config: { presence: { key: me.id }, broadcast: { self: false } } }); chRef.current = ch; ch
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'presentation_sessions', filter: `id=eq.${id}` }, (p) => {
        const row = p.new as { state: RoomState; status: string; state_version: number };
        if (row.status === 'ended') setEnded(true);
        if (!isPresenter && row.state_version >= version.current) { version.current = row.state_version; setSt(row.state); }
      })
      .on('broadcast', { event: 'question' }, (p) => setQuestions((q) => [...q, p.payload as { name: string; text: string }].slice(-50)))
      .on('presence', { event: 'sync' }, () => setPeople(Array.from(new Set(Object.values(ch.presenceState()).flat().map((x) => String((x as { name?: string }).name ?? ''))).values()).filter(Boolean)))
      .subscribe(async (s) => { if (s === 'SUBSCRIBED') await ch.track({ name: me.name }); });
    return () => { c.removeChannel(ch); };
  }, [id, live, isPresenter, me.id, me.name]);

  // the presenter's changes are saved (and so reach everyone) after a short pause, so typing is not sent letter by letter
  const push = useCallback((next: RoomState) => {
    setSt(next);
    if (!isPresenter || !sb.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { version.current += 1; void sb.current!.from('presentation_sessions').update({ state: next, state_version: version.current, updated_at: new Date().toISOString() }).eq('id', id); }, 250);
  }, [isPresenter, id]);

  const last = Math.max(0, st.slides.length - 1), s = st.slides[Math.min(st.n, last)], go = (d: number) => push({ ...st, n: Math.min(last, Math.max(0, st.n + d)) });
  useEffect(() => {
    if (!isPresenter) return;
    const k = (e: KeyboardEvent) => { if (st.tab !== 'slides' || (e.target as HTMLElement).closest('input,textarea,select')) return; if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1); } if (e.key === 'ArrowLeft') go(-1); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  const addLine = () => { const t = line.trim().slice(0, 300); if (!t) return; push({ ...st, lines: [...st.lines, t].slice(-200) }); setLine(''); };
  const shown = safeUrl(st.url);
  const shownVideo = safeUrl(st.video ?? '');
  const ask = () => { const t = question.trim().slice(0, 300); if (!t || !chRef.current) return; void chRef.current?.send({ type: 'broadcast', event: 'question', payload: { name: me.name, text: t } }); setQuestions((q) => [...q, { name: me.name, text: t }].slice(-50)); setQuestion(''); };

  return (
    <div className="stg prg">
      <div className="gl cd" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div className="seg" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={st.tab === k} className={st.tab === k ? 'on' : ''} disabled={!isPresenter} onClick={() => push({ ...st, tab: k })}>{l}</button>)}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="chip" style={{ color: ended ? 'var(--mut)' : 'var(--no)' }}>{ended ? 'Ended' : '● Live'}</span>
            <button className="pb" onClick={() => stage.current?.requestFullscreen?.()}>Full screen</button>
            {isPresenter && !ended && goLiveHref && <a className="pb" href={goLiveHref}>Broadcast outside</a>}
            {isPresenter && !ended && <form action={endSession.bind(null, id)} onSubmit={(e) => { if (!window.confirm('End this session for everyone?')) e.preventDefault(); }}><button className="pb" style={{ color: 'var(--no)' }}>End</button></form>}
          </div>
        </div>
        <div ref={stage} style={{ aspectRatio: '16/9', borderRadius: 18, background: 'var(--tx)', border: '1px solid var(--gb)', padding: 40, display: 'grid', alignContent: 'center', gap: 14, position: 'relative', overflow: 'hidden' }}>
          {ended && <div className="chip" style={{ position: 'absolute', top: 14, right: 14 }}>This session has ended</div>}
          {st.tab === 'slides' && (s ? <div><div className="mono" style={{ color: 'var(--ac)' }}>Slide {Math.min(st.n, last) + 1} of {st.slides.length}</div><div style={{ fontSize: 'clamp(26px,4vw,44px)', letterSpacing: '-.03em', marginTop: 12, lineHeight: 1.1 }}>{s.title}</div>{s.subtitle && <div className="mut" style={{ fontSize: 'clamp(15px,1.6vw,18px)', marginTop: 14 }}>{s.subtitle}</div>}</div> : <div className="mut">No slides in this session.</div>)}
          {st.tab === 'dashboard' && (bars.length === 0 ? <div className="mut">No task data yet.</div> : <div><div className="mono mut" style={{ marginBottom: 16 }}>Task completion by company</div><div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 200 }}>{bars.map((b) => <div key={b.name} style={{ flex: 1, textAlign: 'center' }}><div style={{ height: `${Math.max(4, b.pct) * 1.8}px`, background: b.color, borderRadius: '6px 6px 0 0' }} /><div style={{ fontSize: 13, marginTop: 8 }}>{b.pct}%</div><div className="mut" style={{ fontSize: 12 }}>{b.name}</div></div>)}</div></div>)}
          {st.tab === 'browser' && (shown ? <iframe title="Shared page" src={shown} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" referrerPolicy="no-referrer" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, background: '#fff' }} /> : <div className="mut">{isPresenter ? 'Enter an https address below to show a page.' : 'The presenter has not opened a page yet.'}</div>)}
          {st.tab === 'cinema' && (shownVideo ? <video key={shownVideo} src={shownVideo} controls={isPresenter} autoPlay={!!st.playing} playsInline style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#000' }} ref={(el) => { if (el && !isPresenter) { if (st.playing && el.paused) void el.play().catch(() => undefined); if (!st.playing && !el.paused) el.pause(); } }} /> : <div className="mut">{isPresenter ? 'Paste a direct https video link (mp4 or webm) below.' : 'The presenter has not started a video yet.'}</div>)}
          {st.tab === 'console' && <div className="mono" style={{ fontSize: 13, lineHeight: 1.7, overflow: 'auto', maxHeight: '100%', whiteSpace: 'pre-wrap' }}>{st.lines.length ? st.lines.map((l, i) => <div key={i}><span className="mut">$ </span>{l}</div>) : <span className="mut">Nothing on the console yet.</span>}</div>}
        </div>
        {isPresenter && !ended && (
          <div style={{ display: 'flex', gap: 10, marginTop: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            {st.tab === 'slides' && <><button className="pb" onClick={() => go(-1)} disabled={st.n === 0}>← Previous</button><button className="pb" onClick={() => go(1)} disabled={st.n >= last}>Next →</button></>}
            {st.tab === 'browser' && <form style={{ display: 'flex', gap: 8, flex: 1 }} onSubmit={(e) => { e.preventDefault(); push({ ...st, url: safeUrl(url.trim()) }); }}><input aria-label="Page address" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 1 }} /><button className="pb pri" type="submit">Show</button></form>}
            {st.tab === 'cinema' && <form style={{ display: 'flex', gap: 8, flex: 1, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); push({ ...st, video: safeUrl(video.trim()), playing: true }); }}><input aria-label="Video address" placeholder="https://…/video.mp4" value={video} onChange={(e) => setVideo(e.target.value)} style={{ flex: 1, minWidth: 200 }} /><button className="pb pri" type="submit">Show video</button>{shownVideo && <button className="pb" type="button" onClick={() => push({ ...st, playing: !st.playing })}>{st.playing ? 'Pause for everyone' : 'Play for everyone'}</button>}</form>}
            {st.tab === 'console' && <form style={{ display: 'flex', gap: 8, flex: 1 }} onSubmit={(e) => { e.preventDefault(); addLine(); }}><input aria-label="Console line" placeholder="Type a line and press Enter" value={line} onChange={(e) => setLine(e.target.value)} style={{ flex: 1 }} maxLength={300} /><button className="pb" type="submit">Add</button><button className="pb" type="button" onClick={() => push({ ...st, lines: [] })}>Clear</button></form>}
          </div>)}
      </div>
      <div style={{ display: 'grid', gap: 16 }}>
        <div className="gl cd"><div className="mono mut" style={{ marginBottom: 10 }}>Live audience</div>
          <div style={{ display: 'grid', gap: 8, fontSize: 14 }}>
            <div>{presenterName} <span className="chip">Presenting</span></div>
            {people.filter((p) => p !== presenterName).map((p) => <div key={p}>{p}</div>)}
            {!live && <div className="mut" style={{ fontSize: 12 }}>Live updates need the real database connection.</div>}
            {live && people.filter((p) => p !== presenterName).length === 0 && <div className="mut" style={{ fontSize: 13 }}>No one else has joined yet.</div>}
          </div></div>
        {isPresenter && <div className="gl cd"><div className="mono mut" style={{ marginBottom: 10 }}>Presenter notes</div><div className="mut" style={{ fontSize: 14, lineHeight: 1.6 }}>{st.tab === 'slides' ? (notes[Math.min(st.n, last)] ? <RichText text={notes[Math.min(st.n, last)]} /> : 'No notes for this slide.') : 'Notes show here while you are on Slides.'}</div></div>}
        <div className="gl cd"><div className="mono mut" style={{ marginBottom: 10 }}>Questions</div>
          <div style={{ display: 'grid', gap: 8, fontSize: 14 }}>
            {questions.map((q, i) => <div key={i}><b style={{ fontWeight: 500 }}>{q.name}</b><div className="mut" style={{ fontSize: 13 }}>{q.text}</div></div>)}
            {questions.length === 0 && <div className="mut" style={{ fontSize: 13 }}>No questions yet.</div>}
            {!ended && !isPresenter && <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); ask(); }}><input aria-label="Ask a question" placeholder="Ask the presenter…" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} style={{ flex: 1, minWidth: 0 }} /><button className="pb" type="submit">Ask</button></form>}
          </div></div>
        {isPresenter && backPath && companyClients && (
          <div className="gl cd"><div className="mono mut" style={{ marginBottom: 10 }}>Invite a client</div>
            {companyClients.length === 0 ? <div className="mut" style={{ fontSize: 13 }}>No clients for this company yet. Add one from Client portal.</div> : (
              <div style={{ display: 'grid', gap: 8, fontSize: 14 }}>
                {companyClients.map((c) => (
                  <div key={c.userId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span>{c.name}{c.invited && <span className="chip" style={{ marginLeft: 8 }}>Invited</span>}</span>
                    {c.invited
                      ? <form action={removeClientFromSession.bind(null, id, backPath, c.userId)}><button className="pb" style={{ height: 30, color: 'var(--no)' }} type="submit">Remove</button></form>
                      : <form action={inviteClientToSession.bind(null, id, backPath)}><input type="hidden" name="client" value={c.userId} /><button className="pb" style={{ height: 30 }} type="submit">Invite</button></form>}
                  </div>))}
                <p className="mut" style={{ margin: 0, fontSize: 12 }}>Invited clients join from their portal and only watch. They cannot drive the stage.</p>
              </div>)}
          </div>)}
        <div className="gl cd"><div className="mono mut" style={{ marginBottom: 6 }}>Session</div><div style={{ fontSize: 14 }}>{title}</div></div>
      </div>
    </div>
  );
}
