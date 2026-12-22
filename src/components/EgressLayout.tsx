'use client';
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, type RemoteParticipant, type RemoteTrack } from 'livekit-client';
import GuestTiles, { type GuestTile } from '@/components/GuestTiles';

// Custom LiveKit egress layout: exactly the ADITH programme output
// (host scene, guest grid, pushed comment) rendered for the YouTube
// mirror RTMP stream. LiveKit passes ?url=&token= to this page.
export default function EgressLayout() {
  const [scene, setScene] = useState('camera');
  const [guests, setGuests] = useState<GuestTile[]>([]);
  const [spot, setSpot] = useState<{ name: string; body: string } | null>(null);
  const camRef = useRef<HTMLVideoElement>(null);
  const cam2Ref = useRef<HTMLVideoElement>(null);
  const screenRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const tracks = useRef<Map<string, RemoteTrack>>(new Map());

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const url = q.get('url') ?? ''; const token = q.get('token') ?? '';
    if (!url || !token) return;
    const room = new Room({ adaptiveStream: false, dynacast: false });
    const attach = () => {
      const want: Record<string, HTMLVideoElement | null> = { camera: camRef.current, camera2: cam2Ref.current, screen: screenRef.current };
      tracks.current.forEach((track, name) => {
        if (track.kind === Track.Kind.Audio) { if (audioRef.current) track.attach(audioRef.current); return; }
        const el = want[name];
        if (el) { track.attach(el); void el.play().catch(() => {}); }
      });
    };
    const sync = () => {
      const list: GuestTile[] = [];
      room.remoteParticipants.forEach((p: RemoteParticipant) => {
        if (!p.identity.startsWith('guest-')) return;
        let cam: RemoteTrack | null = null;
        p.trackPublications.forEach((pub) => {
          if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera && pub.track && !pub.isMuted) cam = pub.track as RemoteTrack;
        });
        let avatar: string | null = null;
        try { avatar = (JSON.parse(p.metadata || '{}') as { avatar?: string | null }).avatar ?? null; } catch { /* ignore */ }
        list.push({ identity: p.identity, name: p.name || 'Guest', avatar, track: cam });
      });
      setGuests(list); attach();
    };
    room.on(RoomEvent.TrackSubscribed, (track, pub, p) => {
      if (p.identity.startsWith('host-')) {
        const name = track.kind === Track.Kind.Audio ? `audio-${p.identity}`
          : (pub.trackName || (pub.source === Track.Source.ScreenShare ? 'screen' : 'camera'));
        tracks.current.set(name, track);
      } else if (track.kind === Track.Kind.Audio) {
        tracks.current.set(`audio-${p.identity}`, track);
      }
      sync();
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => { track.detach(); sync(); });
    room.on(RoomEvent.ParticipantConnected, sync);
    room.on(RoomEvent.ParticipantDisconnected, sync);
    room.on(RoomEvent.TrackMuted, sync);
    room.on(RoomEvent.TrackUnmuted, sync);
    room.connect(url, token).then(() => {
      attach(); sync();
      // Signal LiveKit egress that the layout is ready to record/stream.
      console.log('START_RECORDING');
    }).catch(() => {});
    const poll = () => {
      fetch('/api/live-status', { cache: 'no-store' }).then((r) => r.json())
        .then((d) => { if (d.scene) setScene(d.scene); }).catch(() => {});
      fetch('/api/live/comments', { cache: 'no-store' }).then((r) => r.json())
        .then((d) => setSpot(d.spotlight ? { name: d.spotlight.name, body: d.spotlight.body } : null)).catch(() => {});
    };
    poll(); const t = setInterval(poll, 3000);
    return () => { clearInterval(t); void room.disconnect().catch(() => {}); };
  }, []);

  const showScreen = scene === 'screen' || scene === 'camera-screen';
  const pip = scene === 'camera-screen';
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', overflow: 'hidden' }}>
      <video ref={screenRef} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', display: showScreen ? 'block' : 'none' }} />
      <video ref={camRef} autoPlay playsInline muted style={pip
        ? { position: 'absolute', right: 24, bottom: 24, width: '26%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 16, border: '3px solid rgba(255,255,255,.7)' }
        : { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: !showScreen && scene !== 'camera2' ? 'block' : 'none' }} />
      <video ref={cam2Ref} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: scene === 'camera2' ? 'block' : 'none' }} />
      <audio ref={audioRef} autoPlay />
      <GuestTiles guests={guests} />
      {spot && (
        <div style={{ position: 'absolute', left: 28, bottom: 28, maxWidth: '60%', background: 'rgba(8,10,16,.85)', color: '#fff', borderRadius: 16, padding: '16px 20px', borderLeft: '5px solid #3DD6C3' }}>
          <div style={{ fontSize: 13, opacity: .75, textTransform: 'uppercase', letterSpacing: '.1em' }}>{spot.name}</div>
          <div style={{ fontSize: 28, lineHeight: 1.35, marginTop: 4 }}>{spot.body}</div>
        </div>
      )}
    </div>
  );
}
