'use client';
import { useCallback, useEffect, useState } from 'react';
import { liveSessionId } from '@/lib/liveSession';

type Comment = { id: string; name: string; body: string; status: string };

// Public viewer comments on /live: shown on screen straight away and in
// the workspace manager queue; manager can spotlight, hide or remove.
export default function LiveComments() {
  const [comments, setComments] = useState<Comment[]>([]);
  const [name, setName] = useState(''); const [body, setBody] = useState(''); const [note, setNote] = useState('');
  const load = useCallback(() => {
    fetch('/api/live/comments', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { if (d.ok) setComments(d.comments ?? []); }).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);
  const send = async () => {
    if (body.trim().length < 2) return;
    const r = await fetch('/api/live/comments', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, body, sessionId: liveSessionId() }) });
    const d = await r.json().catch(() => ({}));
    setNote(d.ok ? 'On screen now. The team sees it in the workspace too.' : d.error || 'Could not send.');
    if (d.ok) { setBody(''); load(); }
  };
  return (
    <div style={{ border: '1px solid var(--bd)', borderRadius: 16, background: 'var(--card)', padding: 18, display: 'grid', gap: 12 }}>
      <div className="mono">Live comments — on screen straight away</div>
      <div style={{ display: 'grid', gap: 10, maxHeight: 320, overflowY: 'auto' }}>
        {comments.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Comments appear here and on the live picture straight away. The manager may spotlight yours.</div>}
        {comments.map((c) => (
          <div key={c.id} style={{ fontSize: 14, lineHeight: 1.5, ...(c.status === 'spotlight' ? { border: '1px solid var(--ac)', borderRadius: 10, padding: '8px 10px' } : {}) }}>
            <div className="mono mut" style={{ fontSize: 10 }}>{c.name}{c.status === 'spotlight' ? ' · ON SCREEN' : ''}</div>
            <div>{c.body}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="in" placeholder="Your name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} style={{ flex: '0 1 160px' }} aria-label="Your name" />
        <input className="in" placeholder="Write a comment or question" maxLength={300} value={body} onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void send()} style={{ flex: '1 1 220px' }} aria-label="Comment" />
        <button type="button" className="pb pri" onClick={() => void send()}>Send</button>
      </div>
      {note && <div role="status" style={{ fontSize: 13, color: 'var(--ac)' }}>{note}</div>}
    </div>
  );
}
