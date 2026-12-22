'use client';
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, VideoQuality, type RemoteTrack, type RemoteTrackPublication, type RemoteParticipant } from 'livekit-client';
import LikeButton from '@/components/LikeButton';
import GuestTiles, { type GuestTile } from '@/components/GuestTiles';
import { useLiveStatus, type ClientLive } from '@/components/useLiveStatus';

// Public platform player: viewers watch the ADITH broadcast here on the
// site (landing Live section and /live). Subscribe-only token from
// /api/live; layout follows the host's scene in realtime.
export default function PlatformLivePlayer({ initial }: { initial: ClientLive }) {
  const status = useLiveStatus(initial);
  const scene = status.scene ?? 'camera';
  const [joined, setJoined] = useState(false);
  const [viewers, setViewers] = useState(0);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState('');
  const [spot, setSpot] = useState<{ name: string; body: string } | null>(null);
  const [latest, setLatest] = useState<{ id: string; name: string; body: string }[]>([]);
  const [guests, setGuests] = useState<GuestTile[]>([]);
  const [hostOff, setHostOff] = useState<{ name: string; avatar: string | null } | null>(null);
  const roomRef = useRef<Room | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<HTMLVideoElement>(null);
  const cam2Ref = useRef<HTMLVideoElement>(null);
  const screenRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const tracksRef = useRef<Map<string, RemoteTrack>>(new Map());
  const pubsRef = useRef<Map<string, RemoteTrackPublication>>(new Map());

  const attach = () => {
    const want: Record<string, HTMLVideoElement | null> = { camera: camRef.current, camera2: cam2Ref.current, screen: screenRef.current };
    // Screen share fix: adaptiveStream pauses tracks whose element is
    // display:none, so explicitly enable every publication (screen at
    // high quality) on subscribe and on every scene change, then
    // re-attach and play — otherwise the shared screen never appears.
    pubsRef.current.forEach((pub, name) => {
      try {
        pub.setEnabled(true);
        if (name === 'screen' || name === 'camera') pub.setVideoQuality(VideoQuality.HIGH);
      } catch { /* older publication */ }
    });
    tracksRef.current.forEach((track, name) => {
      if (track.kind === Track.Kind.Audio) { if (audioRef.current) track.attach(audioRef.current); return; }
      const el = want[name];
      if (el) { track.attach(el); void el.play().catch(() => {}); }
    });
  };

  useEffect(() => {
    if (!status.live || status.source !== 'platform') return;
    let stop = false;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    const onSub = (track: RemoteTrack, pub: RemoteTrackPublication, _p: RemoteParticipant) => {
      const name = track.kind === Track.Kind.Audio ? 'audio' : (pub.trackName || (pub.source === Track.Source.ScreenShare ? 'screen' : 'camera'));
      tracksRef.current.set(name, track);
      pubsRef.current.set(name, pub);
      attach();
    };
    room.on(RoomEvent.TrackSubscribed, onSub);
    room.on(RoomEvent.TrackUnsubscribed, (track) => { track.detach(); syncPeople(); });
    const meta = (p: RemoteParticipant) => { try { return JSON.parse(p.metadata || '{}') as { avatar?: string | null }; } catch { return {}; } };
    const syncPeople = () => {
      const list: GuestTile[] = [];
      room.remoteParticipants.forEach((p) => {
        let cam: RemoteTrack | null = null;
        p.trackPublications.forEach((pub) => {
          if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera && pub.track && !pub.isMuted) cam = pub.track as RemoteTrack;
        });
        if (p.identity.startsWith('guest-')) list.push({ identity: p.identity, name: p.name || 'Guest', avatar: meta(p).avatar ?? null, track: cam });
        if (p.identity.startsWith('host-')) setHostOff(cam ? null : { name: p.name || 'ADITH host', avatar: meta(p).avatar ?? null });
      });
      setGuests(list);
    };
    room.on(RoomEvent.ParticipantConnected, syncPeople);
    room.on(RoomEvent.ParticipantDisconnected, syncPeople);
    room.on(RoomEvent.TrackMuted, syncPeople);
    room.on(RoomEvent.TrackUnmuted, syncPeople);
    room.on(RoomEvent.TrackPublished, syncPeople);
    room.on(RoomEvent.TrackUnpublished, syncPeople);
    const count = () => setViewers(Math.max(0, room.numParticipants - 1));
    room.on(RoomEvent.ParticipantConnected, count);
    room.on(RoomEvent.ParticipantDisconnected, count);
    room.on(RoomEvent.Disconnected, () => { if (!stop) setJoined(false); });
    (async () => {
      try {
        const r = await fetch('/api/live', { cache: 'no-store' });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || 'Could not join the live stream.');
        await room.connect(d.url, d.token);
        if (stop) { await room.disconnect(); return; }
        setJoined(true); count(); attach(); syncPeople();
      } catch (e) { if (!stop) setError(e instanceof Error ? e.message : 'Could not join the live stream.'); }
    })();
    return () => { stop = true; tracksRef.current.clear(); pubsRef.current.clear(); void room.disconnect(); roomRef.current = null; setJoined(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.live, status.source]);

  useEffect(() => { attach(); }, [scene, joined]);
  // Comments on screen straight away: latest viewer comments overlay,
  // plus the manager-pushed spotlight above them. Realtime 3s poll.
  useEffect(() => {
    const load = () => fetch('/api/live/comments', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => {
        setSpot(d.spotlight ? { name: d.spotlight.name, body: d.spotlight.body } : null);
        const rows = (d.comments ?? []) as { id: string; name: string; body: string; status: string }[];
        setLatest(rows.filter((c) => c.status !== 'spotlight').slice(0, 3).reverse());
      }).catch(() => {});
    load(); const t = setInterval(load, 3000); return () => clearInterval(t);
  }, []);
  useEffect(() => { if (audioRef.current) audioRef.current.muted = muted; }, [muted, joined]);

  const showScreen = scene === 'screen' || scene === 'camera-screen';
  const mainCam = scene === 'camera2' ? 'camera2' : 'camera';
  const pip = scene === 'camera-screen';
  const goFullscreen = async () => {
    try {
      await wrapRef.current?.requestFullscreen();
      const so = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await so.lock?.('landscape').catch(() => {});
    } catch { /* fullscreen blocked; player already fills the phone screen */ }
  };
  return (
    <div ref={wrapRef} className="live-player">
      <video ref={screenRef} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', display: showScreen ? 'block' : 'none' }} />
      <video ref={camRef} autoPlay playsInline muted style={pip
        ? { position: 'absolute', right: 14, bottom: 14, width: '26%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 12, border: '2px solid rgba(255,255,255,.7)' }
        : { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: !showScreen && mainCam === 'camera' ? 'block' : 'none' }} />
      <video ref={cam2Ref} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: scene === 'camera2' ? 'block' : 'none' }} />
      <audio ref={audioRef} autoPlay muted />
      {!joined && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 15, padding: 16, textAlign: 'center' }}>{error || 'Connecting to the ADITH live stream…'}</span>}
      <span className="onair" style={{ position: 'absolute', top: 16, left: 16, pointerEvents: 'none' }}><i />LIVE</span>
      {latest.length > 0 && (
        <div style={{ position: 'absolute', left: 16, bottom: spot ? 118 : 16, display: 'grid', gap: 6, maxWidth: 'min(420px, calc(100% - 32px))', pointerEvents: 'none' }}>
          {latest.map((c) => (
            <div key={c.id} style={{ background: 'rgba(8,10,16,.72)', color: '#fff', borderRadius: 10, padding: '7px 12px', fontSize: 13, lineHeight: 1.4 }}>
              <span className="mono" style={{ fontSize: 10, opacity: .75 }}>{c.name} · </span>{c.body}
            </div>
          ))}
        </div>
      )}
      {spot && (
        <div style={{ position: 'absolute', left: 16, bottom: 16, maxWidth: 'min(560px, calc(100% - 32px))', background: 'rgba(8,10,16,.82)', color: '#fff', borderRadius: 14, padding: '12px 16px', borderLeft: '4px solid var(--ac, #7c5cff)' }}>
          <div className="mono" style={{ fontSize: 10, opacity: .75 }}>{spot.name}</div>
          <div style={{ fontSize: 'clamp(15px,2.4vw,20px)', lineHeight: 1.35, marginTop: 2 }}>{spot.body}</div>
        </div>
      )}
      {hostOff && !showScreen && scene !== 'camera2' && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', textAlign: 'center' }}>
          <div>
            {hostOff.avatar
              ? <img src={hostOff.avatar} alt="" style={{ width: 110, height: 110, borderRadius: '50%', objectFit: 'cover' }} />
              : <div aria-hidden="true" style={{ width: 110, height: 110, margin: '0 auto', borderRadius: '50%', background: 'rgba(255,255,255,.16)', display: 'grid', placeItems: 'center', fontSize: 44 }}>{hostOff.name.slice(0, 1).toUpperCase()}</div>}
            <div style={{ marginTop: 12, fontSize: 19 }}>{hostOff.name}</div>
            <div style={{ opacity: .75, fontSize: 13 }}>Host · camera off</div>
          </div>
        </div>
      )}
      <GuestTiles guests={guests} />
      <div style={{ position: 'absolute', right: 14, top: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
        {joined && <span className="mono" style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 12 }}>{viewers} watching</span>}
        <LikeButton likes={status.likes ?? 0} startedAt={status.startedAt} overlay />
        <button type="button" className="pb" onClick={() => setMuted((m) => !m)} style={{ height: 34, fontSize: 13 }}>{muted ? 'Unmute' : 'Mute'}</button>
        <button type="button" className="pb" onClick={() => void goFullscreen()} style={{ height: 34, fontSize: 13 }}>Fullscreen</button>
      </div>
    </div>
  );
}
