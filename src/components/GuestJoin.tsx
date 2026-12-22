'use client';
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

// Guest speaker join page (invite link). Camera optional: camera off
// shows name + profile picture tile on the livestream.
export default function GuestJoin() {
  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [camOn, setCamOn] = useState(true);
  const [status, setStatus] = useState('invited');
  const [msg, setMsg] = useState('');
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const roomRef = useRef<Room | null>(null);
  const prevRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('t') ?? ''); }, []);
  useEffect(() => () => { void roomRef.current?.disconnect().catch(() => {}); streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);

  const preview = async (on: boolean) => {
    streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null;
    if (!on) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = s;
      if (prevRef.current) { prevRef.current.srcObject = s; void prevRef.current.play().catch(() => {}); }
    } catch { setMsg('Camera blocked. You can still join with camera off.'); setCamOn(false); }
  };

  const request = async () => {
    setMsg('');
    if (!name.trim()) { setMsg('Enter your name first.'); return; }
    const r = await fetch('/api/live/guests', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'request', token, name: name.trim(), avatarUrl: avatarUrl.trim() }) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) { setMsg(d.error || 'Invite not valid.'); return; }
    setStatus(d.status);
    setMsg(d.status === 'approved' || d.status === 'active' ? 'Approved — press Join live.' : 'Request sent. Waiting for the host to approve you…');
  };

  useEffect(() => {
    if (!token || joined || status === 'invited') return;
    const t = setInterval(() => {
      fetch('/api/live/guests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'status', token }) })
        .then((r) => r.json()).then((d) => { if (d.ok) setStatus(d.status); }).catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [token, status, joined]);

  const join = async () => {
    setMsg('');
    const r = await fetch('/api/live/guests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'token', token }) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) { setMsg(d.error || 'Could not join yet.'); if (d.status) setStatus(d.status); return; }
    try {
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      room.on(RoomEvent.Disconnected, () => { setJoined(false); setMsg('You left the livestream, or the host removed you.'); });
      await room.connect(d.url, d.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      if (camOn) await room.localParticipant.setCameraEnabled(true);
      setJoined(true); setStatus('active');
      setMsg(camOn ? 'You are live with camera. The audience can see and hear you.' : 'You are live with camera off. Audience sees your name + profile picture tile and hears you.');
    } catch { setMsg('Could not connect. Check your connection and try again.'); }
  };

  const toggleCam = async () => {
    const next = !camOn; setCamOn(next);
    if (joined) await roomRef.current?.localParticipant.setCameraEnabled(next).catch(() => {});
    else await preview(next);
  };
  const toggleMic = async () => {
    const next = !muted; setMuted(next);
    await roomRef.current?.localParticipant.setMicrophoneEnabled(!next).catch(() => {});
  };
  const leave = async () => { await roomRef.current?.disconnect().catch(() => {}); setJoined(false); setMsg('You left the livestream.'); };

  if (!token) return <p style={{ fontSize: 16, lineHeight: 1.6 }}>This page needs a guest invite link from the ADITH host.</p>;
  return (
    <div style={{ display: 'grid', gap: 14, maxWidth: 560 }}>
      <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 16, background: '#000', overflow: 'hidden' }}>
        <video ref={prevRef} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: camOn && !joined ? 'block' : 'none' }} />
        {(!camOn || joined) && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', textAlign: 'center', padding: 16 }}>
            <div>
              {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: 84, height: 84, borderRadius: '50%', objectFit: 'cover' }} />
                : <div aria-hidden="true" style={{ width: 84, height: 84, margin: '0 auto', borderRadius: '50%', background: 'rgba(255,255,255,.16)', display: 'grid', placeItems: 'center', fontSize: 34 }}>{(name || 'G').slice(0, 1).toUpperCase()}</div>}
              <div style={{ marginTop: 10, fontSize: 17 }}>{name || 'Guest'}</div>
              <div style={{ opacity: .75, fontSize: 13 }}>{joined ? 'Live now' : 'Camera off tile preview'}</div>
            </div>
          </div>
        )}
      </div>
      {!joined && <>
        <label className="mono mut" htmlFor="gname">Your name (shown on screen)</label>
        <input id="gname" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Your full name" style={{ margin: 0 }} />
        <label className="mono mut" htmlFor="gavatar">Profile picture link (optional)</label>
        <input id="gavatar" value={avatarUrl} maxLength={500} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…/your-photo.jpg" style={{ margin: 0 }} />
      </>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="pb" onClick={() => void toggleCam()}>{camOn ? 'Turn camera off' : 'Turn camera on'}</button>
        {joined && <button type="button" className="pb" onClick={() => void toggleMic()}>{muted ? 'Unmute mic' : 'Mute mic'}</button>}
        {!joined && status !== 'approved' && status !== 'active' &&
          <button type="button" className="pb pri" onClick={() => void request()}>Request to join</button>}
        {!joined && (status === 'approved' || status === 'active') &&
          <button type="button" className="pb pri" onClick={() => void join()} style={{ background: 'var(--no)', borderColor: 'var(--no)', color: '#fff' }}>● Join live</button>}
        {joined && <button type="button" className="pb" onClick={() => void leave()} style={{ background: 'var(--no)', borderColor: 'var(--no)', color: '#fff' }}>Leave live</button>}
      </div>
      <p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: 0 }}>
        Status: <b>{status}</b>. The host approves guests before they can speak. Keep this page open while you wait.
      </p>
      {msg && <p role="status" style={{ fontSize: 15, lineHeight: 1.6, margin: 0 }}>{msg}</p>}
    </div>
  );
}
