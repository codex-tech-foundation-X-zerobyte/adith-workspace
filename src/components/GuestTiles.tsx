'use client';
import type { RemoteTrack } from 'livekit-client';

export type GuestTile = { identity: string; name: string; avatar: string | null; track: RemoteTrack | null };

// Guest grid overlay: camera on = video tile, camera off = name +
// profile picture tile. Used by public player, programme output, egress.
export default function GuestTiles({ guests }: { guests: GuestTile[] }) {
  if (!guests.length) return null;
  return (
    <div style={{ position: 'absolute', right: 14, bottom: 14, display: 'grid', gap: 8, width: 'min(220px, 34vw)' }}>
      {guests.slice(0, 4).map((g) => (
        <div key={g.identity} style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 12, background: '#14161c', overflow: 'hidden', border: '2px solid rgba(255,255,255,.7)' }}>
          {g.track
            ? <video autoPlay playsInline muted ref={(el) => { if (el && g.track) { g.track.attach(el); void el.play().catch(() => {}); } }}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            : <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff' }}>
                {g.avatar
                  ? <img src={g.avatar} alt="" style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }} />
                  : <span aria-hidden="true" style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(255,255,255,.16)', display: 'grid', placeItems: 'center', fontSize: 22 }}>{g.name.slice(0, 1).toUpperCase()}</span>}
              </div>}
          <span style={{ position: 'absolute', left: 8, bottom: 6, padding: '2px 8px', borderRadius: 999, background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 11 }}>{g.name}</span>
        </div>
      ))}
      {guests.length > 4 && <span className="mono" style={{ color: '#fff', fontSize: 11, textAlign: 'right' }}>+{guests.length - 4} more guests</span>}
    </div>
  );
}
