'use client';
import { useCallback, useEffect, useState } from 'react';

type Comment = { id: string; name: string; body: string; status: string; created_at: string };

// Broadcast manager comment queue: approve, push to the public live
// overlay (spotlight), take off screen, hide, remove. Realtime 5s poll.
export default function CommentManager() {
  const [comments, setComments] = useState<Comment[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    fetch('/api/live/comments', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'queue' }) })
      .then((r) => r.json()).then((d) => { if (d.ok) setComments(d.comments ?? []); }).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);
  const act = async (id: string, action: string) => {
    setError('');
    const r = await fetch('/api/live/comments', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, action }) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) setError(d.error || 'That did not work.');
    load();
  };
  const visible = comments.filter((c) => c.status !== 'hidden');
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>
        Viewer comments show on the public live picture <b>straight away</b> and land here in realtime so the
        team can answer questions. <b>Push to screen</b> spotlights one big on the picture; Hide/Remove takes
        a comment off everywhere.
      </p>
      {error && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>{error}</p>}
      {visible.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No viewer comments yet.</p>}
      {visible.map((c) => (
        <div key={c.id} style={{ border: `1px solid ${c.status === 'spotlight' ? 'var(--ac)' : 'var(--gb)'}`, borderRadius: 12, padding: '10px 12px', display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>
            <span className="mono mut" style={{ fontSize: 10 }}>{c.name} · {c.status === 'spotlight' ? 'ON SCREEN' : c.status}</span>
            <div>{c.body}</div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {c.status !== 'spotlight'
              ? <button type="button" className="pb pri" style={{ height: 34, fontSize: 13 }} onClick={() => void act(c.id, 'spotlight')}>Push to screen</button>
              : <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(c.id, 'unspotlight')}>Take off screen</button>}
            {c.status === 'pending' && <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(c.id, 'approve')}>Approve</button>}
            <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(c.id, 'hide')}>Hide</button>
            <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(c.id, 'remove')}>Remove</button>
          </div>
        </div>
      ))}
    </div>
  );
}
