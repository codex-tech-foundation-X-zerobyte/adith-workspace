'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, LocalVideoTrack, LocalAudioTrack, Track } from 'livekit-client';
import { describeMediaError, getLocalMedia, listDevices, stopStream, type Devices } from '@/lib/rtc';
import GuestTiles, { type GuestTile } from '@/components/GuestTiles';

type Scene = 'camera' | 'camera2' | 'screen' | 'camera-screen';
const SCENE_LABELS: Record<Scene, string> = {
  camera: 'Camera', camera2: 'Second camera', screen: 'Screen', 'camera-screen': 'Camera + Screen',
};

// HQ Live studio broadcast console: the platform itself livestreams.
// Host preview + programme output (exactly what the public sees on the
// landing page), camera/mic pickers, optional second camera (e.g.
// right-angle), screen share, scene switching, Start/End live.
export default function BroadcastStudio({ initialLive, initialTitle, initialScene, initialYoutubeMirror = false, initialLikes = 0 }: { initialLive: boolean; initialTitle: string; initialScene: Scene; initialYoutubeMirror?: boolean; initialLikes?: number }) {
  const [title, setTitle] = useState(initialTitle || 'ADITH live');
  const [scene, setScene] = useState<Scene>(initialScene);
  const [live, setLive] = useState(initialLive);
  const [publishing, setPublishing] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [viewers, setViewers] = useState(0);
  const [likes, setLikes] = useState(initialLikes);
  const [ytMirror, setYtMirror] = useState(initialYoutubeMirror);
  const [stats, setStats] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [guests, setGuests] = useState<GuestTile[]>([]);
  const [devs, setDevs] = useState<Devices>({ mic: [], cam: [], spk: [] });
  const [cam, setCam] = useState(''); const [cam2, setCam2] = useState(''); const [mic, setMic] = useState('');
  const [hasCam, setHasCam] = useState(false); const [hasCam2, setHasCam2] = useState(false); const [hasScreen, setHasScreen] = useState(false);
  const roomRef = useRef<Room | null>(null);
  const camStream = useRef<MediaStream | null>(null);
  const cam2Stream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const published = useRef<Map<string, LocalVideoTrack | LocalAudioTrack>>(new Map());
  const progScreen = useRef<HTMLVideoElement>(null);
  const progCam = useRef<HTMLVideoElement>(null);
  const progCam2 = useRef<HTMLVideoElement>(null);
  const prevCam = useRef<HTMLVideoElement>(null);
  const prevCam2 = useRef<HTMLVideoElement>(null);
  const prevScreen = useRef<HTMLVideoElement>(null);

  const bind = useCallback(() => {
    const set = (el: HTMLVideoElement | null, s: MediaStream | null) => {
      if (el && el.srcObject !== s) { el.srcObject = s; if (s) void el.play().catch(() => {}); }
    };
    set(progCam.current, camStream.current); set(prevCam.current, camStream.current);
    set(progCam2.current, cam2Stream.current); set(prevCam2.current, cam2Stream.current);
    set(progScreen.current, screenStream.current); set(prevScreen.current, screenStream.current);
  }, []);
  useEffect(() => { bind(); }, [bind, hasCam, hasCam2, hasScreen, scene]);

  // Remember chosen devices; prefer an external camera over the built-in.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('adith-live-devices') ?? '{}') as { cam?: string; cam2?: string; mic?: string };
      if (saved.cam) setCam(saved.cam);
      if (saved.cam2) setCam2(saved.cam2);
      if (saved.mic) setMic(saved.mic);
    } catch { /* ignore */ }
    void listDevices().then(setDevs);
  }, []);
  useEffect(() => {
    try { localStorage.setItem('adith-live-devices', JSON.stringify({ cam, cam2, mic })); } catch { /* ignore */ }
  }, [cam, cam2, mic]);
  useEffect(() => {
    if (cam || devs.cam.length < 2) return;
    const external = devs.cam.find((d) => d.label && !/integrated|built[- ]?in|facetime|internal/i.test(d.label));
    if (external) setCam(external.deviceId);
  }, [devs.cam, cam]);

  // Likes + YouTube mirror status, realtime.
  useEffect(() => {
    const load = () => fetch('/api/live-status', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { setLikes(d.likes ?? 0); setYtMirror(!!d.youtubeMirror); }).catch(() => {});
    load(); const t = setInterval(load, 5000); return () => clearInterval(t);
  }, []);

  // Live resolution/FPS readout from the actual programme track.
  useEffect(() => {
    const read = () => {
      const stream = scene === 'screen' || scene === 'camera-screen' ? screenStream.current
        : scene === 'camera2' ? cam2Stream.current : camStream.current;
      const track = stream?.getVideoTracks()[0];
      if (!track) { setStats(''); return; }
      const s = track.getSettings();
      const label = scene === 'screen' || scene === 'camera-screen' ? 'Screen' : scene === 'camera2' ? 'Second camera' : 'Main camera';
      setStats(`${label} · ${s.width ?? '?'}×${s.height ?? '?'} · ${Math.round(s.frameRate ?? 30)} fps`);
    };
    read(); const t = setInterval(read, 1000); return () => clearInterval(t);
  }, [scene, hasCam, hasCam2, hasScreen]);

  const control = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) throw new Error(d.error || 'That did not work.');
    return d;
  };

  const publishStream = async (name: string, stream: MediaStream | null, source: Track.Source) => {
    const room = roomRef.current; if (!room || !stream) return;
    const old = published.current.get(name);
    if (old) { await room.localParticipant.unpublishTrack(old).catch(() => {}); published.current.delete(name); }
    const track = stream.getVideoTracks()[0]; if (!track) return;
    const lt = new LocalVideoTrack(track, undefined, false);
    // 1080p30 broadcast: main camera ~4 Mbps, screen ~3 Mbps (detail),
    // second camera ~2.5 Mbps. 30fps is the right opening setting.
    const maxBitrate = name === 'camera' ? 4_000_000 : name === 'screen' ? 3_000_000 : 2_500_000;
    await room.localParticipant.publishTrack(lt, { name, source, simulcast: true, videoEncoding: { maxBitrate, maxFramerate: 30 } });
    published.current.set(name, lt);
  };

  const startCamera = async (which: 'cam' | 'cam2', deviceId: string) => {
    setError('');
    try {
      const s = await getLocalMedia(true, { broadcast: true, cam: deviceId || undefined, mic: which === 'cam' ? (mic || undefined) : undefined });
      if (which === 'cam') { stopStream(camStream.current); camStream.current = s; setHasCam(true); }
      else { const v = new MediaStream(s.getVideoTracks()); s.getAudioTracks().forEach((t) => t.stop()); stopStream(cam2Stream.current); cam2Stream.current = v; setHasCam2(true); }
      void listDevices().then(setDevs); bind();
      if (publishing) await publishStream(which === 'cam' ? 'camera' : 'camera2', which === 'cam' ? camStream.current : cam2Stream.current, Track.Source.Camera);
    } catch (e) { setError(describeMediaError(e, true)); }
  };

  const shareScreen = async () => {
    setError('');
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } }, audio: false });
      const vt = s.getVideoTracks()[0];
      if (vt) { try { vt.contentHint = 'detail'; } catch { /* ignore */ } }
      stopStream(screenStream.current); screenStream.current = s; setHasScreen(true); bind();
      vt?.addEventListener('ended', () => { setHasScreen(false); screenStream.current = null; });
      if (publishing) await publishStream('screen', s, Track.Source.ScreenShare);
      // Sharing while scene = Camera showed viewers only the camera.
      // Switch to Camera + Screen so the shared screen is actually seen.
      if (scene === 'camera' || scene === 'camera2') await switchScene('camera-screen');
    } catch { setError('Screen share was cancelled or blocked. Use Chrome or Edge on a computer to share your screen.'); }
  };

  const switchScene = async (next: Scene) => {
    setScene(next);
    if ((next === 'screen' || next === 'camera-screen') && !screenStream.current) {
      setError('No screen shared yet — pick the screen/window to share, viewers will then see it.');
      await shareScreen();
    } else if (publishing && screenStream.current && (next === 'screen' || next === 'camera-screen')) {
      // Re-publish so viewer tracks resume reliably on scene change.
      await publishStream('screen', screenStream.current, Track.Source.ScreenShare).catch(() => {});
    }
    if (next === 'camera2' && !cam2Stream.current) setError('Second camera is off — turn it on below, or pick the Camera scene.');
    if (live) { try { await control({ action: 'scene', scene: next, title }); } catch (e) { setError(e instanceof Error ? e.message : 'Scene switch failed.'); } }
  };

  const startLive = async () => {
    setBusy('start'); setError('');
    try {
      if (!camStream.current) await startCamera('cam', cam);
      if (!camStream.current) throw new Error('Camera is not on yet. Allow camera access, then press Start live again.');
      const d = await control({ action: 'host-token' });
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      const count = () => setViewers(Math.max(0, room.numParticipants - 1));
      const syncGuests = () => {
        const list: GuestTile[] = [];
        room.remoteParticipants.forEach((p) => {
          if (!p.identity.startsWith('guest-')) return;
          let cam: GuestTile['track'] = null;
          p.trackPublications.forEach((pub) => {
            if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera && pub.track && !pub.isMuted) cam = pub.track as GuestTile['track'];
          });
          let avatar: string | null = null;
          try { avatar = (JSON.parse(p.metadata || '{}') as { avatar?: string | null }).avatar ?? null; } catch { /* ignore */ }
          list.push({ identity: p.identity, name: p.name || 'Guest', avatar, track: cam });
        });
        setGuests(list);
      };
      room.on(RoomEvent.ParticipantConnected, () => { count(); syncGuests(); });
      room.on(RoomEvent.ParticipantDisconnected, () => { count(); syncGuests(); });
      room.on(RoomEvent.TrackSubscribed, syncGuests);
      room.on(RoomEvent.TrackUnsubscribed, syncGuests);
      room.on(RoomEvent.TrackMuted, syncGuests);
      room.on(RoomEvent.TrackUnmuted, syncGuests);
      await room.connect(d.url, d.token);
      await publishStream('camera', camStream.current, Track.Source.Camera);
      const audio = camStream.current.getAudioTracks()[0];
      if (audio) {
        const at = new LocalAudioTrack(audio, undefined, false);
        await room.localParticipant.publishTrack(at, { name: 'microphone', source: Track.Source.Microphone });
        published.current.set('microphone', at);
      }
      if (cam2Stream.current) await publishStream('camera2', cam2Stream.current, Track.Source.Camera);
      if (screenStream.current) await publishStream('screen', screenStream.current, Track.Source.ScreenShare);
      await control({ action: 'start', title, scene });
      setPublishing(true); setLive(true); count();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the livestream.');
      await roomRef.current?.disconnect().catch(() => {}); roomRef.current = null;
    } finally { setBusy(''); }
  };

  const endLive = async () => {
    setBusy('end'); setError('');
    try {
      await control({ action: 'end' });
      setLive(false); setPublishing(false); setViewers(0);
      published.current.clear();
      await roomRef.current?.disconnect().catch(() => {}); roomRef.current = null;
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not end the livestream.'); }
    finally { setBusy(''); }
  };

  const toggleMic = async () => {
    const t = published.current.get('microphone') as LocalAudioTrack | undefined;
    const next = !micMuted; setMicMuted(next);
    camStream.current?.getAudioTracks().forEach((a) => { a.enabled = !next; });
    if (t) { if (next) await t.mute().catch(() => {}); else await t.unmute().catch(() => {}); }
  };

  const toggleCamera = async () => {
    const next = !camOff; setCamOff(next);
    camStream.current?.getVideoTracks().forEach((t) => { t.enabled = !next; });
    const lt = published.current.get('camera') as LocalVideoTrack | undefined;
    if (lt) { if (next) await lt.mute().catch(() => {}); else await lt.unmute().catch(() => {}); }
  };

  useEffect(() => () => { void roomRef.current?.disconnect().catch(() => {}); stopStream(camStream.current); stopStream(cam2Stream.current); stopStream(screenStream.current); }, []);

  const showScreen = scene === 'screen' || scene === 'camera-screen';
  const pip = scene === 'camera-screen';
  const vid = (extra: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', ...extra });
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {live ? <span className="on-air"><i />ON AIR — ADITH platform{publishing ? ` · ${viewers} watching` : ' · reconnect to publish'} · ♥ {likes}</span>
          : <span className="mono mut">OFF AIR — viewers see the offline card</span>}
        <span className="mono" style={{ fontSize: 12, padding: '4px 10px', borderRadius: 999, border: '1px solid var(--gb)', color: ytMirror ? 'var(--no)' : 'var(--mut, inherit)' }}>
          YouTube mirror: {ytMirror ? 'ON — also live on @ADITHtech' : 'OFF — ADITH only'}
        </span>
        <span style={{ flex: 1 }} />
        {!live
          ? <button className="pb pri" type="button" onClick={() => void startLive()} disabled={!!busy} style={{ background: 'var(--no)', borderColor: 'var(--no)', color: '#fff', minHeight: 44, padding: '0 22px', fontSize: 15 }}>{busy === 'start' ? 'Starting…' : '● Start live'}</button>
          : <>
              {!publishing && <button className="pb pri" type="button" onClick={() => void startLive()} disabled={!!busy} style={{ minHeight: 44 }}>Reconnect &amp; publish</button>}
              <button className="pb" type="button" onClick={() => void endLive()} disabled={!!busy} style={{ background: 'var(--no)', borderColor: 'var(--no)', color: '#fff', minHeight: 44, padding: '0 22px' }}>{busy === 'end' ? 'Ending…' : 'End live'}</button>
            </>}
      </div>
      <label className="mono mut" htmlFor="livetitle">Stream title (shown to viewers)</label>
      <input id="livetitle" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)}
        onBlur={() => { if (live) void control({ action: 'scene', scene, title }).catch(() => {}); }} style={{ maxWidth: 560 }} />
      {error && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, lineHeight: 1.6, margin: 0 }}>{error}</p>}
      <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>
        {ytMirror
          ? 'YouTube mirror is ON: the stream is also live on @ADITHtech because a YouTube stream was started separately in YouTube Studio.'
          : 'YouTube mirror is OFF: starting live here streams on ADITH only, not YouTube. To mirror, also start a stream in YouTube Studio (optional card below) — nothing starts on YouTube by itself.'}
      </p>

      <div className="mono mut">Programme output — exactly what viewers see on the landing page</div>
      <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 14, background: '#000', overflow: 'hidden', border: live ? '2px solid var(--no)' : '1px solid var(--gb)' }}>
        <video ref={progScreen} autoPlay playsInline muted style={vid({ inset: 0, width: '100%', height: '100%', objectFit: 'contain', display: showScreen ? 'block' : 'none' })} />
        <video ref={progCam} autoPlay playsInline muted style={pip
          ? vid({ right: 14, bottom: 14, width: '26%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 12, border: '2px solid rgba(255,255,255,.7)' })
          : vid({ inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: !showScreen && scene !== 'camera2' ? 'block' : 'none' })} />
        <video ref={progCam2} autoPlay playsInline muted style={vid({ inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: scene === 'camera2' ? 'block' : 'none' })} />
        {!hasCam && !hasScreen && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 15, padding: 16, textAlign: 'center' }}>Turn your camera on below, choose a scene, then press Start live. Viewers watch here on ADITH — no YouTube needed.</span>}
        {live && <span className="onair" style={{ position: 'absolute', top: 14, left: 14 }}><i />LIVE</span>}
        {stats && <span className="mono" style={{ position: 'absolute', left: 14, bottom: 14, padding: '4px 10px', borderRadius: 999, background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 12 }}>{stats}</span>}
        {camOff && !showScreen && scene !== 'camera2' && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', textAlign: 'center' }}>
            <div><div style={{ fontSize: 19 }}>Host camera off</div><div style={{ opacity: .75, fontSize: 13 }}>Viewers see your name + profile picture tile</div></div>
          </div>
        )}
        <GuestTiles guests={guests} />
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Scene">
        {(Object.keys(SCENE_LABELS) as Scene[]).map((s) => (
          <button key={s} type="button" className="pb" aria-pressed={scene === s} onClick={() => void switchScene(s)}
            style={{ minHeight: 42, ...(scene === s ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : {}) }}>
            {scene === s ? '● ' : ''}{SCENE_LABELS[s]}
          </button>
        ))}
        <button type="button" className="pb" onClick={() => void toggleMic()} style={{ minHeight: 42 }}>{micMuted ? 'Unmute mic' : 'Mute mic'}</button>
        <button type="button" className="pb" onClick={() => void toggleCamera()} style={{ minHeight: 42 }}>{camOff ? 'Turn host camera on' : 'Host camera off (name + picture tile)'}</button>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0, flex: '1 1 320px' }}>
          Camera sources list <b>every connected camera</b>: external webcam, video camera (HDMI capture),
          or a phone acting as camera (DroidCam / Iriun / Camo) — plug it in, refresh devices, pick it for
          main or second camera. Laptop camera is fine for testing. The manager can run this studio
          (scenes, comments, end) while the host is the face on camera.
        </p>
        <button type="button" className="pb" onClick={() => void listDevices().then(setDevs)}>Refresh devices</button>
      </div>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))' }}>
        {([
          { key: 'cam' as const, label: 'Main camera — external webcam / video camera / phone camera', has: hasCam, ref: prevCam, value: cam, set: setCam },
          { key: 'cam2' as const, label: 'Second camera (e.g. right-angle)', has: hasCam2, ref: prevCam2, value: cam2, set: setCam2 },
        ]).map((c) => (
          <div key={c.key} style={{ border: '1px solid var(--gb)', borderRadius: 14, padding: 12, display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 14 }}>{c.label}</div>
            <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 10, background: '#000', overflow: 'hidden' }}>
              <video ref={c.ref} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: c.has ? 'block' : 'none' }} />
              {!c.has && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 13 }}>Off</span>}
            </div>
            {devs.cam.length > 0 && (
              <select aria-label={`${c.label} device`} value={c.value} onChange={(e) => { c.set(e.target.value); if (c.has) void startCamera(c.key, e.target.value); }}>
                <option value="">Default camera</option>
                {devs.cam.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
              </select>
            )}
            <button type="button" className="pb" onClick={() => void startCamera(c.key, c.value)}>{c.has ? 'Restart camera' : 'Turn on'}</button>
          </div>
        ))}
        <div style={{ border: '1px solid var(--gb)', borderRadius: 14, padding: 12, display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 14 }}>Screen share (show the product)</div>
          <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 10, background: '#000', overflow: 'hidden' }}>
            <video ref={prevScreen} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', display: hasScreen ? 'block' : 'none' }} />
            {!hasScreen && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 13 }}>Not sharing</span>}
          </div>
          <button type="button" className="pb" onClick={() => void shareScreen()}>{hasScreen ? 'Change shared screen' : 'Share screen'}</button>
          {devs.mic.length > 1 && (
            <select aria-label="Microphone device" value={mic} onChange={(e) => { setMic(e.target.value); if (hasCam) void startCamera('cam', cam); }}>
              <option value="">Default microphone</option>
              {devs.mic.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
            </select>
          )}
        </div>
      </div>
      <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0, maxWidth: 760 }}>
        How it works: press <b>Start live</b> here and the stream appears by itself in the landing page Live
        section, hero and header (within a few seconds, no refresh) and on the public Live page with viewer
        questions. Switch scenes any time — viewers see the change. <b>End live</b> returns everything to
        offline. YouTube is only an optional mirror now.
      </p>
    </div>
  );
}
