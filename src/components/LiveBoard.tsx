'use client';
import { useState } from 'react';
import { RichText } from '@/components/Markdown';
import LocalTime from '@/components/LocalTime';
import { askQuestion } from '@/app/(site)/live/actions';

export type Stream = { id: string; title: string; description: string | null; status: string; scheduled_at: string | null; playback_url: string | null; scene?: string | null };
export type Question = { id: string; stream_id: string; name: string; body: string };

const ics = (s: Stream) => {
  const d = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const t0 = new Date(s.scheduled_at!).getTime();
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ADITH//Live//EN', 'BEGIN:VEVENT', `UID:${s.id}@adith`, `DTSTAMP:${d(Date.now())}`, `DTSTART:${d(t0)}`, `DTEND:${d(t0 + 36e5)}`, `SUMMARY:${s.title.replace(/[,;\n]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
};

// Live board: stage and details on the left, approved viewer questions on the right, the schedule below.
export default function LiveBoard({ streams, questions }: { streams: Stream[]; questions: Question[] }) {
  const [id, setId] = useState(streams[0]?.id ?? '');
  const [draft, setDraft] = useState(''), [name, setName] = useState(''), [note, setNote] = useState('');
  const cur = streams.find((s) => s.id === id) ?? streams[0];
  const qs = cur ? questions.filter((q) => q.stream_id === cur.id) : [];
  const send = async () => {
    if (!cur || draft.trim().length < 3) return;
    const fd = new FormData(); fd.set('stream_id', cur.id); fd.set('body', draft); fd.set('name', name);
    const r = await askQuestion(fd); setNote(r.ok ? 'Thank you. Your question was sent to the team.' : r.error ?? ''); if (r.ok) setDraft('');
  };
  const live = cur?.status === 'live', ended = cur?.status === 'ended';
  return (
    <>
      <div className="cols" style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 24, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="stage hd" style={{ animationDelay: '.2s' }}>
            {cur?.playback_url && (live || ended)
              ? <iframe src={cur.playback_url} title={cur.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="strict-origin-when-cross-origin" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
              : <span className="mono mut" style={{ fontSize: 11 }}>{cur ? 'The picture will appear here.' : 'Nothing is scheduled yet.'}</span>}
            {cur && <div style={{ position: 'absolute', top: 16, left: 16, display: 'flex', gap: 10, alignItems: 'center', pointerEvents: 'none' }}>
              {live ? <span className="onair"><i />LIVE</span> : <span className="chip mut" style={{ background: 'var(--bg)' }}>{ended ? 'REPLAY' : 'STARTS SOON'}</span>}</div>}
          </div>
          {cur && <>
            <div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}><span className="chip" style={{ color: 'var(--ac)' }}>Group</span>{live && cur.scene && <span className="chip mut">Now showing: {cur.scene}</span>}<span className="chip mut">{live ? 'Live now' : cur.scheduled_at ? <LocalTime iso={cur.scheduled_at} /> : ended ? 'Replay' : 'Time to be announced'}</span></div>
              <h2 style={{ fontSize: 32, lineHeight: 1.15 }}>{cur.title}</h2>
              {cur.description && <div className="mut" style={{ fontSize: 16, lineHeight: 1.6, margin: '12px 0 0', maxWidth: 640 }}><RichText text={cur.description} /></div>}
            </div>
            {cur.status === 'scheduled' && cur.scheduled_at && <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}><a className="pb pri" download="adith-live.ics" href={ics(cur)}>Add to calendar</a></div>}
          </>}
        </div>
        <div style={{ border: '1px solid var(--bd)', borderRadius: 16, background: 'var(--card)', display: 'flex', flexDirection: 'column', height: 420 }}>
          <div className="mono" style={{ padding: '16px 18px', borderBottom: '1px solid var(--bd)' }}>Questions</div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px', display: 'grid', gap: 12, alignContent: 'start' }}>
            {qs.map((m) => <div key={m.id}><div className="mono mut" style={{ fontSize: 10 }}>{m.name}</div><div style={{ fontSize: 14, lineHeight: 1.5, marginTop: 3 }}><RichText text={m.body} /></div></div>)}
            {qs.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Questions approved by the team appear here.</div>}
            {note && <div role="status" style={{ fontSize: 13, color: 'var(--ac)' }}>{note}</div>}
          </div>
          <div className="cpg" style={{ display: 'flex', gap: 8, padding: 12, borderTop: '1px solid var(--bd)' }}>
            <label htmlFor="q" style={{ position: 'absolute', left: -9999 }}>Ask a question</label>
            <input id="q" className="in" placeholder="Ask a question" maxLength={300} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} disabled={!cur} />
            <button className="pb pri" style={{ padding: '0 16px' }} onClick={send} disabled={!cur}>Send</button>
          </div>
        </div>
      </div>
      {streams.length > 0 && <div style={{ marginTop: 56 }}>
        <div className="mono mut" style={{ marginBottom: 16 }}>Schedule</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 14 }}>
          {streams.map((e) => (
            <button key={e.id} className={`ev${cur?.id === e.id ? ' on' : ''}`} onClick={() => { setId(e.id); setNote(''); }}>
              <div style={{ flex: 1 }}><div className="mono mut" style={{ fontSize: 10 }}>{e.status === 'live' ? 'Live now' : e.scheduled_at ? <LocalTime iso={e.scheduled_at} /> : e.status === 'ended' ? 'Replay' : 'Time to be announced'}</div><div style={{ fontSize: 17, marginTop: 6, letterSpacing: '-.02em' }}>{e.title}</div></div>
              <span className="chip" style={{ color: 'var(--ac)' }}>Group</span>
            </button>))}
        </div>
      </div>}
    </>
  );
}
