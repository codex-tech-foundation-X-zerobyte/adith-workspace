'use client';
import { useCallback, useEffect, useState } from 'react';

type Guest = { id: string; name: string | null; avatar_url: string | null; status: string; created_at: string };

// Manager guest control (TikTok-style): invite by link, approve, mute,
// remove. Guests may join with camera off — name + profile picture tile.
export default function GuestManager() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [invite, setInvite] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    fetch('/api/live/guests', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { if (d.ok) setGuests(d.guests ?? []); }).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  const create = async () => {
    setMsg('');
    const r = await fetch('/api/live/guests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create' }) });
    const d = await r.json().catch(() => ({}));
    if (d.ok) setInvite(`${window.location.origin}${d.invitePath}`);
    else setMsg(d.error || 'Could not create invite.');
    load();
  };
  const act = async (id: string, action: string) => {
    setMsg('');
    const r = await fetch('/api/live/guests', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, action }) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) setMsg(d.error || 'That did not work.');
    load();
  };
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0, maxWidth: 760 }}>
        Invite guest speakers like TikTok live: send the invite link, guest requests to join (camera on or
        off — off shows their name + profile picture tile), you approve, and they appear in the guest grid
        beside the host on the public picture. Mute or remove any guest any time.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="pb pri" onClick={() => void create()}>Create guest invite link</button>
        {invite && <>
          <input readOnly value={invite} aria-label="Guest invite link" style={{ flex: '1 1 280px', margin: 0 }} onFocus={(e) => e.target.select()} />
          <button type="button" className="pb" onClick={() => { void navigator.clipboard?.writeText(invite); setMsg('Invite link copied. Send it to your guest.'); }}>Copy link</button>
        </>}
      </div>
      {msg && <p role="status" style={{ fontSize: 14, margin: 0 }}>{msg}</p>}
      {guests.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No guests invited yet.</p>}
      {guests.map((g) => (
        <div key={g.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', border: '1px solid var(--gb)', borderRadius: 12, padding: '10px 12px' }}>
          {g.avatar_url
            ? <img src={g.avatar_url} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }} />
            : <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--tint)', display: 'grid', placeItems: 'center', fontSize: 15 }}>{(g.name || 'G').slice(0, 1).toUpperCase()}</span>}
          <span style={{ flex: '1 1 160px', fontSize: 15 }}>{g.name || 'Invited guest'} <span className="mono mut" style={{ fontSize: 11 }}>· {g.status}</span></span>
          {g.status === 'pending' && <>
            <button type="button" className="pb pri" style={{ height: 34, fontSize: 13 }} onClick={() => void act(g.id, 'approve')}>Approve to speak</button>
            <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(g.id, 'reject')}>Decline</button>
          </>}
          {(g.status === 'approved' || g.status === 'active') && <>
            <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(g.id, 'mute')}>Mute mic</button>
            <button type="button" className="pb" style={{ height: 34, fontSize: 13 }} onClick={() => void act(g.id, 'unmute')}>Unmute</button>
            <button type="button" className="pb" style={{ height: 34, fontSize: 13, background: 'var(--no)', borderColor: 'var(--no)', color: '#fff' }} onClick={() => void act(g.id, 'remove')}>Remove guest</button>
          </>}
        </div>
      ))}
    </div>
  );
}
