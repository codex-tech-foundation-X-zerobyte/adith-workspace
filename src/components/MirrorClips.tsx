'use client';
import { useCallback, useEffect, useState } from 'react';

type Marker = { id: string; title: string; scene: string; kind: string; offset_seconds: number; youtube_video_id: string | null; created_at: string };
const fmt = (s: number) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// YouTube mirror controls + clip markers (manager). Mirror = LiveKit
// egress RTMP to @ADITHtech; key only in Vercel env YOUTUBE_STREAM_KEY.
export default function MirrorClips() {
  const [mirrorOn, setMirrorOn] = useState(false);
  const [keyConfigured, setKeyConfigured] = useState<boolean | null>(null);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [ytId, setYtId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => {
    fetch('/api/live/mirror', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { if (d.ok) { setMirrorOn(!!d.mirrorOn); setKeyConfigured(!!d.keyConfigured); } }).catch(() => {});
    fetch('/api/live/clips', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { if (d.ok) { setMarkers(d.markers ?? []); setYtId(d.youtubeVideoId ?? null); } }).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);
  const act = async (url: string, body: Record<string, unknown>, method = 'POST') => {
    setBusy(url + String(body.action ?? '')); setMsg('');
    const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) setMsg(d.error || 'That did not work.');
    setBusy(''); load();
  };
  const exportClips = () => {
    const rows = markers.map((m) => {
      const vid = m.youtube_video_id || ytId;
      return `${fmt(m.offset_seconds)}\t${m.title}\t${m.scene}\t${m.kind}\t${vid ? `https://www.youtube.com/watch?v=${vid}&t=${m.offset_seconds}s` : ''}`;
    });
    const blob = new Blob([`offset\ttitle\tscene\tkind\tyoutube\n${rows.join('\n')}`], { type: 'text/tab-separated-values' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'adith-live-clip-markers.tsv'; a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong style={{ fontSize: 16 }}>YouTube mirror — @ADITHtech</strong>
          <span className="mono" style={{ fontSize: 12, padding: '4px 10px', borderRadius: 999, border: '1px solid var(--gb)', color: mirrorOn ? 'var(--no)' : undefined }}>
            {mirrorOn ? 'ON — also live on YouTube' : 'OFF — ADITH only'}
          </span>
          <span style={{ flex: 1 }} />
          {!mirrorOn
            ? <button type="button" className="pb pri" disabled={!!busy} onClick={() => void act('/api/live/mirror', { action: 'start' })}>Start YouTube mirror</button>
            : <button type="button" className="pb" disabled={!!busy} onClick={() => void act('/api/live/mirror', { action: 'stop' })} style={{ background: 'var(--no)', borderColor: 'var(--no)', color: '#fff' }}>Stop mirror</button>}
        </div>
        <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0, maxWidth: 760 }}>
          Simulcast the same programme output (scenes, guests, pushed comments) to YouTube for subscribers.
          Start the ADITH livestream first, then Start mirror. <b>Quota warning:</b> free LiveKit egress is
          about <b>60 minutes/month</b> — enough for a short test, not a long opening. Paid plan decision is Samuel&apos;s.
          {keyConfigured === false && <> <b>Setup needed:</b> Samuel adds <code>YOUTUBE_STREAM_KEY</code> in Vercel
          (adith-workspace → Settings → Environment Variables; value from YouTube Studio → Go Live → Stream key),
          then redeploys. Never paste the key in chat.</>}
          {keyConfigured && <> Stream key is configured in Vercel secrets.</>}
        </p>
      </div>
      <div style={{ display: 'grid', gap: 10, borderTop: '1px solid var(--gb)', paddingTop: 14 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong style={{ fontSize: 16 }}>Clip saver — markers</strong>
          <span className="mono mut" style={{ fontSize: 12 }}>{markers.length}/200 kept · ~0 MB video stored</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="pb pri" disabled={!!busy} onClick={() => void act('/api/live/clips', {})}>● Mark clip</button>
          <button type="button" className="pb" onClick={exportClips} disabled={!markers.length}>Export markers</button>
        </div>
        <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0, maxWidth: 760 }}>
          Mark clip saves the moment (timestamp, scene) — scene changes and comment spikes mark automatically.
          No video is stored on ADITH (1080p recording would be about 1.8 GB/hour; free storage is about 1 GB total).
          With the YouTube mirror on, YouTube keeps the VOD on their storage and each marker links straight to that moment.
        </p>
        {msg && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, margin: 0 }}>{msg}</p>}
        {markers.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No clip markers yet. Press Mark clip during the livestream.</p>}
        {markers.slice(0, 20).map((m) => {
          const vid = m.youtube_video_id || ytId;
          return (
            <div key={m.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', border: '1px solid var(--gb)', borderRadius: 12, padding: '8px 12px' }}>
              <span className="mono" style={{ fontSize: 13 }}>{fmt(m.offset_seconds)}</span>
              <span style={{ flex: '1 1 180px', fontSize: 14 }}>{m.title} <span className="mut">· {m.scene} · {m.kind}</span></span>
              {vid && <a className="pb" style={{ height: 32, fontSize: 13 }} href={`https://www.youtube.com/watch?v=${vid}&t=${m.offset_seconds}s`} target="_blank" rel="noreferrer">YouTube moment</a>}
              <button type="button" className="pb" style={{ height: 32, fontSize: 13 }} onClick={() => void act('/api/live/clips', { id: m.id }, 'DELETE')}>Delete</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
