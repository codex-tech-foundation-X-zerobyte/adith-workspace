'use client';
import { useEffect, useState } from 'react';
import { liveSessionId } from '@/lib/liveSession';

// Viewer like: one per device/session per broadcast, count realtime via
// the live-status poll (passed in) plus an instant local bump on tap.
export default function LikeButton({ likes, startedAt, overlay = false }: { likes: number; startedAt?: string | null; overlay?: boolean }) {
  const [count, setCount] = useState(likes);
  const [liked, setLiked] = useState(false);
  useEffect(() => { setCount((c) => Math.max(c, likes)); }, [likes]);
  useEffect(() => {
    setLiked(false);
    try { if (startedAt && localStorage.getItem('adith-live-liked') === startedAt) setLiked(true); } catch { /* ignore */ }
  }, [startedAt]);
  const like = async () => {
    if (liked) return;
    setLiked(true); setCount((c) => c + 1);
    try { if (startedAt) localStorage.setItem('adith-live-liked', startedAt); } catch { /* ignore */ }
    try {
      const r = await fetch('/api/live/likes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: liveSessionId() }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok && typeof d.likes === 'number') setCount(d.likes);
    } catch { /* count resyncs on next poll */ }
  };
  return (
    <button type="button" onClick={() => void like()} aria-pressed={liked} aria-label="Like this livestream"
      className="pb" style={{ height: overlay ? 34 : 40, fontSize: 14, padding: '0 14px',
        ...(overlay ? { background: 'rgba(0,0,0,.6)', color: '#fff', borderColor: 'rgba(255,255,255,.35)' } : {}),
        ...(liked ? { color: 'var(--no)', borderColor: 'var(--no)' } : {}) }}>
      {liked ? '♥' : '♡'} {count} {count === 1 ? 'like' : 'likes'}
    </button>
  );
}
