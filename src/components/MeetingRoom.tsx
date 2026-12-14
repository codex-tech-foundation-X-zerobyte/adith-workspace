'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DisconnectReason, Room, RoomEvent, Track, VideoPresets, type Participant } from 'livekit-client';
import { describeMediaError, getLocalMedia, stopStream } from '@/lib/rtc';
import { getMeetingToken, hostEndRoom, hostMuteAll, hostRemove } from '@/app/meet/[code]/actions';

// A voice and video meeting that holds many people. Everyone sends one stream to a LiveKit media server, which passes it on,
// so a room is not limited by how many connections one laptop can hold. Video is only fetched for the people on screen
// (adaptive streaming), everyone is always heard, and big rooms are paged.

type Meeting = { id: string; title: string; company: string; is_host: boolean; access: string };
type Phase = 'lobby' | 'in' | 'left' | 'ended';
type Chat = { id: number; from: string; text: string; mine: boolean };

const PER_PAGE = 12;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const enc = new TextEncoder(), dec = new TextDecoder();

function Tile({ p, screen, big }: { p: Participant; screen?: boolean; big?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const pub = p.getTrackPublication(screen ? Track.Source.ScreenShare : Track.Source.Camera);
  const track = pub?.track, shown = !!track && !pub?.isMuted;
  useEffect(() => { const el = ref.current; if (!el || !track || !shown) return; track.attach(el); return () => { track.detach(el); }; }, [track, shown]);
  const name = p.name || p.identity, speaking = p.isSpeaking && !screen, hand = p.attributes?.hand === '1';
  return (
    <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: 'var(--gh)', border: `2px solid ${speaking ? 'var(--ac)' : 'var(--gb)'}`, aspectRatio: big ? '16 / 9' : '4 / 3', minHeight: 0, display: 'grid', placeItems: 'center' }}>
      <video ref={ref} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: big ? 'contain' : 'cover', background: big ? '#000' : undefined, transform: p.isLocal && !screen ? 'scaleX(-1)' : undefined, display: shown ? 'block' : 'none' }} />
      {!shown && <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 24, background: 'var(--ac)', color: 'var(--acink)' }}>{initials(name)}</div>}
      <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 6, alignItems: 'center', padding: '4px 10px', borderRadius: 999, background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 12, maxWidth: 'calc(100% - 20px)' }}>
        {!screen && !p.isMicrophoneEnabled && <span aria-label="Muted" title="Muted">🔇</span>}{hand && <span aria-label="Hand raised" title="Hand raised">✋</span>}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{screen ? `${name} is presenting` : `${name}${p.isLocal ? ' (you)' : ''}`}</span>
      </div>
    </div>);
}

// remote sound: always attached for everyone, whether or not their picture is on screen
function Sound({ p }: { p: Participant }) {
  const ref = useRef<HTMLAudioElement>(null);
  const track = p.getTrackPublication(Track.Source.Microphone)?.track;
  useEffect(() => { const el = ref.current; if (!el || !track) return; track.attach(el); return () => { track.detach(el); }; }, [track]);
  return <audio ref={ref} autoPlay />;
}

export default function MeetingRoom({ code, meeting, me, guestsAllowed, link }: { code: string; meeting: Meeting; me: { id: string; name: string } | null; guestsAllowed: boolean; link: string }) {
  const [phase, setPhase] = useState<Phase>('lobby');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [wantMic, setWantMic] = useState(true), [wantCam, setWantCam] = useState(true);
  const [, setTick] = useState(0);
  const [conn, setConn] = useState<'connected' | 'reconnecting'>('connected');
  const [page, setPage] = useState(0);
  const [panel, setPanel] = useState<'people' | 'chat' | null>(null);
  const [chat, setChat] = useState<Chat[]>([]);
  const [unread, setUnread] = useState(0);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [host, setHost] = useState(meeting.is_host);
  const [canShare, setCanShare] = useState(false);
  const room = useRef<Room | null>(null);
  const previewRef = useRef<MediaStream | null>(null);
  const panelRef = useRef<typeof panel>(null);
  const raf = useRef(0);
  const chatId = useRef(0);
  const name = me?.name ?? (guestName.trim() || 'Guest');

  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'); }, []);
  useEffect(() => { panelRef.current = panel; if (panel === 'chat') setUnread(0); }, [panel]);
  const bump = useCallback(() => { if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; setTick((t) => t + 1); }); }, []);

  // ---- lobby: preview your camera and microphone before anyone sees you ----
  const acquire = useCallback(async (video: boolean) => {
    stopStream(previewRef.current); previewRef.current = null; setPreview(null);
    try { const s = await getLocalMedia(video); previewRef.current = s; setPreview(s); setError(''); }
    catch (e) {
      if (video) { try { const s = await getLocalMedia(false); previewRef.current = s; setPreview(s); setWantCam(false); setError(`${describeMediaError(e, true)} You can still join with audio only.`); return; } catch { /* fall through */ } }
      setError(describeMediaError(e, video));
    }
  }, []);
  useEffect(() => { if (phase === 'lobby') void acquire(true); }, [phase, acquire]);
  useEffect(() => () => { stopStream(previewRef.current); room.current?.disconnect(); if (raf.current) cancelAnimationFrame(raf.current); }, []);
  const pv = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (pv.current) pv.current.srcObject = preview; }, [preview, phase]);
  const toggleLobbyMic = () => { const n = !wantMic; setWantMic(n); previewRef.current?.getAudioTracks().forEach((t) => { t.enabled = n; }); };
  const toggleLobbyCam = () => { const n = !wantCam; setWantCam(n); previewRef.current?.getVideoTracks().forEach((t) => { t.enabled = n; }); };

  const join = async () => {
    if (!me && guestName.trim().length < 2) { setError('Enter your name to join.'); return; }
    setBusy(true); setError('');
    const r = await getMeetingToken(code, me ? undefined : guestName.trim());
    if (!r.ok) { setError(r.error); setBusy(false); return; }
    setHost(r.isHost);
    stopStream(previewRef.current); previewRef.current = null; setPreview(null); // hand the devices over to the call
    const rm = new Room({
      adaptiveStream: true, dynacast: true,
      videoCaptureDefaults: { resolution: VideoPresets.h360 },
      publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360] },
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    for (const ev of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted,
      RoomEvent.TrackPublished, RoomEvent.TrackUnpublished, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.ParticipantAttributesChanged, RoomEvent.ParticipantNameChanged]) rm.on(ev, bump);
    rm.on(RoomEvent.Reconnecting, () => setConn('reconnecting')).on(RoomEvent.Reconnected, () => { setConn('connected'); bump(); });
    rm.on(RoomEvent.MediaDevicesError, (e) => setError(describeMediaError(e, true)));
    rm.on(RoomEvent.DataReceived, (payload, p) => {
      try {
        const m = JSON.parse(dec.decode(payload)) as { t?: string; text?: string };
        if (m.t !== 'chat' || typeof m.text !== 'string') return;
        const text = m.text.slice(0, 500);
        setChat((c) => [...c.slice(-199), { id: ++chatId.current, from: p?.name || p?.identity || 'Someone', text, mine: false }]);
        if (panelRef.current !== 'chat') setUnread((u) => u + 1);
      } catch { /* not a chat message */ }
    });
    rm.on(RoomEvent.Disconnected, (reason) => {
      room.current = null; bump();
      if (reason === DisconnectReason.ROOM_DELETED) { setPhase('ended'); return; }
      setNote(reason === DisconnectReason.PARTICIPANT_REMOVED ? 'The host removed you from the meeting.' : reason === DisconnectReason.DUPLICATE_IDENTITY ? 'You joined this meeting from another window or device.' : reason === DisconnectReason.CLIENT_INITIATED ? '' : 'You were disconnected from the meeting.');
      setPhase('left');
    });
    try { await rm.connect(r.url, r.token); }
    catch { setError('Could not reach the call service. Check your connection and try again.'); setBusy(false); void acquire(true); return; }
    room.current = rm; setPhase('in'); setBusy(false); setNote('');
    void rm.startAudio().catch(() => { /* needs a click: the Join button was one */ });
    try { await rm.localParticipant.setMicrophoneEnabled(wantMic); } catch (e) { setError(describeMediaError(e, false)); }
    if (wantCam) { try { await rm.localParticipant.setCameraEnabled(true); } catch (e) { setError(describeMediaError(e, true)); } }
    bump();
  };

  const rm = room.current, local = rm?.localParticipant;
  const leave = () => { rm?.disconnect(); };
  const toggleMic = async () => { try { await local?.setMicrophoneEnabled(!local.isMicrophoneEnabled); } catch (e) { setError(describeMediaError(e, false)); } bump(); };
  const toggleCam = async () => { try { await local?.setCameraEnabled(!local.isCameraEnabled); } catch (e) { setError(describeMediaError(e, true)); } bump(); };
  const toggleShare = async () => {
    try { await local?.setScreenShareEnabled(!local.isScreenShareEnabled, { audio: false }); }
    catch (e) { const n = e instanceof DOMException ? e.name : ''; if (n !== 'NotAllowedError' && n !== 'AbortError') setError('Could not start screen sharing.'); }
    bump();
  };
  const toggleHand = async () => { await local?.setAttributes({ hand: local.attributes?.hand === '1' ? '' : '1' }); bump(); };
  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault(); const text = msg.trim().slice(0, 500); if (!text || !local) return;
    try { await local.publishData(enc.encode(JSON.stringify({ t: 'chat', text })), { reliable: true }); setChat((c) => [...c.slice(-199), { id: ++chatId.current, from: 'You', text, mine: true }]); setMsg(''); }
    catch { setError('Your message was not sent.'); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Could not copy. Select the link and copy it.'); } };
  const muteAll = async () => { const r = await hostMuteAll(code); setError(r.ok ? '' : r.error ?? ''); if (r.ok) setNote(`Muted ${r.muted ?? 0} ${r.muted === 1 ? 'person' : 'people'}.`); };
  const remove = async (p: Participant) => { if (!window.confirm(`Remove ${p.name || 'this person'} from the meeting?`)) return; const r = await hostRemove(code, p.identity); if (!r.ok) setError(r.error ?? ''); };
  const endForAll = async () => {
    if (!window.confirm('End this meeting for everyone? The link will stop working.')) return;
    const r = await hostEndRoom(code); if (!r.ok) { setError(r.error ?? ''); return; }
    rm?.disconnect(); setPhase('ended');
  };

  const wrap: React.CSSProperties = { position: 'fixed', inset: 0, background: 'var(--bg)', color: 'var(--ink)', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' };
  const linkRow = (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <code style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'var(--gh)', border: '1px solid var(--gb)', overflowWrap: 'anywhere' }}>{link}</code>
      <button className="pb" style={{ height: 36 }} onClick={copy} type="button">{copied ? 'Copied' : 'Copy link'}</button>
    </div>);

  if (phase === 'left' || phase === 'ended') return (
    <div style={{ ...wrap, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24, gap: 14 }}>
      <h1 style={{ fontSize: 30 }}>{phase === 'ended' ? 'The meeting has ended' : 'You left the meeting'}</h1>
      {phase === 'left' && <p className="mut" style={{ margin: 0 }}>{note || 'You can come back with the same link while it is still open.'}</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        {phase === 'left' && <button className="pb pri" type="button" onClick={() => { setPhase('lobby'); setNote(''); setError(''); }}>Rejoin</button>}
        <a className="pb" href={me ? '/workspace' : '/'}>{me ? 'Back to the workspace' : 'Close'}</a></div>
    </div>);

  if (phase === 'lobby') return (
    <div style={{ ...wrap, overflowY: 'auto' }}>
      <div style={{ margin: 'auto', width: 'min(920px, 100%)', padding: 20, display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', alignItems: 'center' }}>
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: 'var(--gh)', border: '1px solid var(--gb)', aspectRatio: '4 / 3', display: 'grid', placeItems: 'center' }}>
            <video ref={pv} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: preview?.getVideoTracks().length && wantCam ? 'block' : 'none' }} />
            {!(preview?.getVideoTracks().length && wantCam) && <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 24, background: 'var(--ac)', color: 'var(--acink)' }}>{initials(name)}</div>}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="pb" type="button" aria-pressed={!wantMic} onClick={toggleLobbyMic} disabled={!preview}>{wantMic ? '🎙 Mute' : '🔇 Unmute'}</button>
            <button className="pb" type="button" aria-pressed={!wantCam} onClick={toggleLobbyCam} disabled={!preview?.getVideoTracks().length}>{wantCam ? '📷 Turn camera off' : '📷 Turn camera on'}</button>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14 }}>
          <div><div className="mono mut">{meeting.company}</div><h1 style={{ fontSize: 30, marginTop: 8 }}>{meeting.title}</h1></div>
          {me ? <p className="mut" style={{ margin: 0, fontSize: 14 }}>Joining as {me.name}.</p> : (
            <div style={{ display: 'grid', gap: 6 }}>
              <label className="mono mut" htmlFor="gname">Your name</label>
              <input id="gname" className="in" value={guestName} maxLength={60} autoComplete="name" onChange={(e) => setGuestName(e.target.value)} placeholder="So the others know who you are" />
              <span className="mut" style={{ fontSize: 12 }}>You are joining as a guest.{guestsAllowed ? ' The host will see your name.' : ''}</span>
            </div>)}
          {error && <p role="alert" style={{ color: 'var(--no)', margin: 0, fontSize: 14 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="pb pri" type="button" onClick={join} disabled={busy}>{busy ? 'Joining…' : preview ? 'Join now' : 'Join without devices'}</button>
          </div>
          <p className="mut" style={{ fontSize: 13, margin: 0 }}>Your browser will ask to use your microphone and camera. You can mute or turn off the camera at any time.</p>
          {linkRow}
        </div>
      </div>
    </div>);

  // ---- in the room ----
  const remotes = rm ? Array.from(rm.remoteParticipants.values()) : [];
  const total = remotes.length + 1;
  const sorted = total > PER_PAGE ? [...remotes].sort((a, b) => Number(b.isSpeaking) - Number(a.isSpeaking) || Number(b.isCameraEnabled) - Number(a.isCameraEnabled)) : remotes;
  const sharer = remotes.find((p) => p.isScreenShareEnabled) ?? null;
  const everyone: Participant[] = local ? [local, ...sorted] : sorted;
  const pages = Math.max(1, Math.ceil(everyone.length / PER_PAGE)), pg = Math.min(page, pages - 1);
  const visible = sharer ? everyone.slice(0, 8) : everyone.slice(pg * PER_PAGE, pg * PER_PAGE + PER_PAGE);
  const mic = !!local?.isMicrophoneEnabled, cam = !!local?.isCameraEnabled, sharing = !!local?.isScreenShareEnabled, hand = local?.attributes?.hand === '1';
  const cols = visible.length <= 1 ? '1fr' : `repeat(auto-fit, minmax(${visible.length > 6 ? 200 : 260}px, 1fr))`;
  const btn = (on?: boolean): React.CSSProperties => (on ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : {});
  return (
    <div style={wrap}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--gb)', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 200px', minWidth: 0 }}><div style={{ fontSize: 17, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{meeting.title}</div><div className="mut" style={{ fontSize: 12 }}>{meeting.company} · {total} {total === 1 ? 'person' : 'people'}</div></div>
        {pages > 1 && !sharer && <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><button className="pb" style={{ height: 34 }} type="button" onClick={() => setPage(Math.max(0, pg - 1))} disabled={pg === 0} aria-label="Previous page">‹</button><span className="mut">{pg + 1} / {pages}</span><button className="pb" style={{ height: 34 }} type="button" onClick={() => setPage(Math.min(pages - 1, pg + 1))} disabled={pg >= pages - 1} aria-label="Next page">›</button></div>}
        <button className="pb" style={{ height: 36 }} type="button" onClick={copy}>{copied ? 'Link copied' : 'Copy meeting link'}</button>
      </header>
      {conn === 'reconnecting' && <p role="status" style={{ margin: 0, padding: '8px 18px', background: 'var(--gh)', color: 'var(--warn)', fontSize: 14 }}>Connection lost. Reconnecting…</p>}
      {(error || note) && <p role={error ? 'alert' : 'status'} style={{ color: error ? 'var(--no)' : 'var(--ac)', margin: '8px 18px 0', fontSize: 14 }}>{error || note}</p>}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <main style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: 14, display: 'grid', gap: 12, alignContent: 'start', gridTemplateColumns: sharer ? 'minmax(0, 3fr) minmax(0, 1fr)' : cols }}>
          {sharer && <div style={{ gridColumn: 1 }}><Tile p={sharer} screen big /></div>}
          {sharing && !sharer && <div className="gl cd" style={{ gridColumn: '1 / -1', textAlign: 'center' }}>You are sharing your screen. Everyone in the meeting can see it.</div>}
          {sharer ? <div style={{ display: 'grid', gap: 12, gridColumn: 2, gridRow: '1 / span 4', alignContent: 'start' }}>{visible.map((p) => <Tile key={p.identity} p={p} />)}</div> : visible.map((p) => <Tile key={p.identity} p={p} />)}
        </main>
        {panel && (
          <aside aria-label={panel === 'chat' ? 'Chat' : 'People'} style={{ width: 'min(340px, 85vw)', borderLeft: '1px solid var(--gb)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--gb)' }}><b style={{ fontWeight: 500 }}>{panel === 'chat' ? 'Chat' : `People (${total})`}</b><button className="pb" style={{ height: 30 }} type="button" onClick={() => setPanel(null)}>Close</button></div>
            {panel === 'people' ? (
              <div style={{ overflowY: 'auto', padding: '6px 16px', flex: 1 }}>
                {host && <button className="pb" style={{ height: 34, margin: '8px 0' }} type="button" onClick={muteAll}>Mute everyone</button>}
                {everyone.map((p) => <div key={p.identity} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '9px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || p.identity}{p.isLocal ? ' (you)' : ''}</span>
                  {p.attributes?.hand === '1' && <span aria-label="Hand raised">✋</span>}<span aria-label={p.isMicrophoneEnabled ? 'Microphone on' : 'Muted'}>{p.isMicrophoneEnabled ? '🎙' : '🔇'}</span>
                  {host && !p.isLocal && <button className="pb" style={{ height: 28, padding: '0 10px', fontSize: 12 }} type="button" onClick={() => remove(p)}>Remove</button>}</div>)}
              </div>
            ) : (
              <>
                <div role="log" aria-live="polite" style={{ overflowY: 'auto', padding: 14, flex: 1, display: 'grid', gap: 10, alignContent: 'start' }}>
                  {chat.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 0 }}>Messages here are seen by everyone in the meeting and are not saved.</p>}
                  {chat.map((c) => <div key={c.id} style={{ justifySelf: c.mine ? 'end' : 'start', maxWidth: '90%' }}><div className="mut" style={{ fontSize: 11, marginBottom: 3 }}>{c.from}</div><div style={{ padding: '8px 12px', borderRadius: 12, fontSize: 14, background: c.mine ? 'var(--ac)' : 'var(--gh)', color: c.mine ? 'var(--acink)' : 'inherit', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{c.text}</div></div>)}
                </div>
                <form onSubmit={sendChat} style={{ display: 'flex', gap: 8, padding: 12, borderTop: '1px solid var(--gb)' }}><label htmlFor="mc" className="sr">Message</label><input id="mc" className="in" style={{ flex: 1, height: 40 }} value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Message everyone" autoComplete="off" /><button className="pb pri" style={{ height: 40 }} type="submit" disabled={!msg.trim()}>Send</button></form>
              </>)}
          </aside>)}
      </div>
      {remotes.map((p) => <Sound key={p.identity} p={p} />)}
      <footer style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', padding: '12px 14px', borderTop: '1px solid var(--gb)' }}>
        <button className="pb" type="button" aria-pressed={!mic} onClick={toggleMic} style={btn(!mic)}>{mic ? '🎙 Mute' : '🔇 Unmute'}</button>
        <button className="pb" type="button" aria-pressed={!cam} onClick={toggleCam} style={btn(!cam)}>{cam ? '📷 Turn camera off' : '📷 Turn camera on'}</button>
        {canShare ? <button className="pb" type="button" aria-pressed={sharing} onClick={toggleShare} style={btn(sharing)}>{sharing ? '🖥 Stop sharing' : '🖥 Share screen'}</button> : <span className="mut" style={{ alignSelf: 'center', fontSize: 12 }}>This device cannot share its screen.</span>}
        <button className="pb" type="button" aria-pressed={hand} onClick={toggleHand} style={btn(hand)}>{hand ? '✋ Lower hand' : '✋ Raise hand'}</button>
        <button className="pb" type="button" onClick={() => setPanel(panel === 'people' ? null : 'people')} style={btn(panel === 'people')}>People ({total})</button>
        <button className="pb" type="button" onClick={() => setPanel(panel === 'chat' ? null : 'chat')} style={btn(panel === 'chat')}>Chat{unread > 0 ? ` (${unread})` : ''}</button>
        <button className="pb" type="button" onClick={leave} style={{ color: 'var(--no)' }}>Leave</button>
        {host && <button className="pb" type="button" onClick={endForAll} style={{ color: 'var(--no)' }}>End for everyone</button>}
      </footer>
    </div>
  );
}
