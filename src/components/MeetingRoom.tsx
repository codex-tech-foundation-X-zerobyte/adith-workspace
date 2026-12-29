'use client';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { RichText } from '@/components/Markdown';
import { DisconnectReason, Room, RoomEvent, ScreenSharePresets, Track, VideoPresets, type Participant } from 'livekit-client';
import { canPickSpeaker, describeMediaError, getLocalMedia, listDevices, stopStream, type Devices } from '@/lib/rtc';
import Link from 'next/link';
import { getMeetingToken, hostDecide, hostEndRoom, hostMuteAll, hostRemove, hostSetControls } from '@/app/meet/[code]/actions';
import { meetingLive } from '@/lib/meetingLiveClient';
import PingMirabel, { pingLabel, type PingInfo } from '@/components/PingMirabel';
import type { LiveMeeting } from '@/lib/liveMeeting';

// A voice and video meeting that holds many people. Everyone sends one stream to a LiveKit media server, which passes it on,
// so a room is not limited by how many connections one laptop can hold. Video is only fetched for the people on screen
// (adaptive streaming), everyone is always heard, and big rooms are paged.

type Meeting = { id: string; title: string; company: string; scope?: string; is_host: boolean; access: string; locked?: boolean; waiting_room?: boolean };
type Phase = 'lobby' | 'waiting' | 'in' | 'left' | 'ended';
type Chat = { id: number; from: string; text: string; mine: boolean };

const PER_PAGE = 12;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const enc = new TextEncoder(), dec = new TextDecoder();

const Tile = memo(function Tile({ p, screen, big, speaking, hand, micOn, camOn }: { p: Participant; screen?: boolean; big?: boolean; speaking: boolean; hand: boolean; micOn: boolean; camOn: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const pub = p.getTrackPublication(screen ? Track.Source.ScreenShare : Track.Source.Camera);
  const track = pub?.track, shown = !!track && !pub?.isMuted && (screen || camOn);
  useEffect(() => { const el = ref.current; if (!el || !track || !shown) return; track.attach(el); void el.play().catch(() => {}); return () => { track.detach(el); }; }, [track, shown]);
  const name = p.name || p.identity;
  return (
    <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: 'var(--gh)', border: `2px solid ${speaking ? 'var(--ac)' : 'var(--mtg-bd)'}`, aspectRatio: big ? '16 / 9' : '4 / 3', minHeight: 0, display: 'grid', placeItems: 'center' }}>
      <video ref={ref} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: big ? 'contain' : 'cover', background: big ? '#000' : undefined, transform: p.isLocal && !screen ? 'scaleX(-1)' : undefined, display: shown ? 'block' : 'none' }} />
      {!shown && <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 24, background: 'var(--ac)', color: 'var(--acink)' }}>{initials(name)}</div>}
      <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 6, alignItems: 'center', padding: '4px 10px', borderRadius: 999, background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 12, maxWidth: 'calc(100% - 20px)' }}>
        {!screen && !micOn && <span className="mtg-chip">Muted</span>}{hand && <span className="mtg-chip">Hand up</span>}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{screen ? `${name} is presenting` : `${name}${p.isLocal ? ' (you)' : ''}`}</span>
      </div>
    </div>);
});

// remote sound: always attached for everyone, whether or not their picture is on screen
const Sound = memo(function Sound({ p }: { p: Participant }) {
  const ref = useRef<HTMLAudioElement>(null);
  const track = p.getTrackPublication(Track.Source.Microphone)?.track;
  useEffect(() => { const el = ref.current; if (!el || !track) return; track.attach(el); return () => { track.detach(el); }; }, [track]);
  return <audio ref={ref} autoPlay />;
});

// The floating bar's clock ticks every second inside its own component, so
// it can never re-render the bar (or the note being typed in it).
const BarClock = memo(function BarClock({ joinedAt, startsAt, durationMin, waiting }: {
  joinedAt?: number; startsAt?: string; durationMin?: number; waiting: boolean;
}) {
  const [, setNow] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (waiting) return <span className="mtg-bar-clock">waiting for host</span>;
  const elapsed = joinedAt ? Math.max(0, Math.floor((Date.now() - joinedAt) / 1000)) : 0;
  const clock = `${String(Math.floor(elapsed / 3600)).padStart(2, '0')}:${String(Math.floor(elapsed / 60) % 60).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const remain = startsAt && durationMin ? Math.round((new Date(startsAt).getTime() + durationMin * 60000 - Date.now()) / 60000) : null;
  return <span className="mtg-bar-clock">{clock}{remain !== null && remain >= 0 ? ` · ${remain} min left` : ''}</span>;
});

// Quick-document from the floating bar. Own state, memoised: room updates
// (speaking, joining, the clock) never re-render the text being typed.
const QuickDoc = memo(function QuickDoc({ code }: { code: string }) {
  const [kind, setKind] = useState<'note' | 'decision' | 'action' | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const save = async () => {
    if (!kind || busy) return;
    setBusy(true); setMsg('');
    const r = await meetingLive({ op: kind, code, text });
    setBusy(false);
    if (r.ok) { setText(''); setMsg(kind === 'note' ? 'Note added to the meeting minutes.' : kind === 'action' ? 'Action item added to the meeting.' : 'Decision recorded.'); }
    else setMsg(r.error ?? 'That was not saved.');
  };
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Document into this meeting">
        {([['note', 'Add note'], ['decision', 'Add decision'], ['action', 'Add action item']] as const).map(([k, label]) => (
          <button key={k} type="button" className={`pill2${kind === k ? ' on' : ''}`} aria-pressed={kind === k}
            onClick={() => { setKind(kind === k ? null : k); setMsg(''); }}>{label}</button>))}
      </div>
      {kind && (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          <label className="sr" htmlFor="live-doc">{kind === 'note' ? 'Meeting note' : kind === 'decision' ? 'Decision' : 'Action item'}</label>
          <textarea id="live-doc" rows={3} value={text} maxLength={4000} autoFocus onChange={(e) => setText(e.target.value)}
            placeholder={kind === 'note' ? 'Write it into the meeting minutes…' : kind === 'decision' ? 'What was decided?' : 'What must be done, and by whom?'} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="pb pri" type="submit" disabled={busy || text.trim().length < 2} style={{ height: 38 }}>{busy ? 'Saving…' : 'Save to meeting'}</button>
            {msg && <span role="status" style={{ fontSize: 13, color: msg.includes('not') || msg.includes('cannot') || msg.includes('No connection') ? 'var(--no)' : 'var(--ac)' }}>{msg}</span>}
          </div>
        </form>)}
      {!kind && msg && <p role="status" style={{ fontSize: 13, color: 'var(--ac)', margin: '10px 0 0' }}>{msg}</p>}
    </div>);
});

// Chat list + input. The input keeps its own state so room updates never
// re-render the message being typed.
const ChatPanel = memo(function ChatPanel({ chat, onSend, saving }: { chat: Chat[]; onSend: (text: string) => Promise<boolean>; saving?: boolean }) {
  const [msg, setMsg] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await onSend(msg)) setMsg('');
  };
  return (
    <>
      <div role="log" aria-live="polite" style={{ overflowY: 'auto', padding: 14, flex: 1, display: 'grid', gap: 10, alignContent: 'start' }}>
        {chat.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 0 }}>{saving ? 'Chat saving is ON — messages are saved with your name and time for the meeting summary.' : 'Messages here are seen by everyone in the meeting and are not saved.'}</p>}
        {chat.map((c) => <div key={c.id} style={{ justifySelf: c.mine ? 'end' : 'start', maxWidth: '90%' }}><div className="mut" style={{ fontSize: 11, marginBottom: 3 }}>{c.from}</div><div style={{ padding: '8px 12px', borderRadius: 12, fontSize: 14, background: c.mine ? 'var(--ac)' : 'var(--gh)', color: c.mine ? 'var(--acink)' : 'inherit', overflowWrap: 'anywhere' }}><RichText text={c.text} /></div></div>)}
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: 8, padding: 12, borderTop: '1px solid var(--mtg-bd)' }}><label htmlFor="mc" className="sr">Message</label><input id="mc" className="in" style={{ flex: 1, height: 40 }} value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Message everyone" autoComplete="off" /><button className="pb pri" style={{ height: 40 }} type="submit" disabled={!msg.trim()}>Send</button></form>
    </>);
});

type RoomProps = {
  code: string; meeting: Meeting; me: { id: string; name: string } | null; guestsAllowed: boolean; link: string;
  // Live-meeting navigation: minimized = floating bar on other workspace pages,
  // autoJoin = reconnect straight into the call (reload / returning), the rest
  // is the saved descriptor so the bar can show time and workspace links.
  minimized?: boolean; autoJoin?: boolean; initialGuestName?: string; initialMic?: boolean; initialCam?: boolean;
  slug?: string; scope?: string; joinedAt?: number; startsAt?: string; durationMin?: number;
  onJoined?: (patch: Partial<LiveMeeting>) => void; onExit?: () => void;
};

export default function MeetingRoom({ code, meeting, me, guestsAllowed, link, minimized, autoJoin, initialGuestName, initialMic, initialCam, slug, scope, joinedAt, startsAt, durationMin, onJoined, onExit }: RoomProps) {
  const general = scope === 'general' || meeting.scope === 'general';
  const [phase, setPhase] = useState<Phase>('lobby');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [guestName, setGuestName] = useState(initialGuestName ?? '');
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [wantMic, setWantMic] = useState(initialMic ?? true), [wantCam, setWantCam] = useState(initialCam ?? true);
  const [, setTick] = useState(0);
  const [conn, setConn] = useState<'connected' | 'reconnecting'>('connected');
  const [page, setPage] = useState(0);
  const [panel, setPanel] = useState<'people' | 'chat' | 'devices' | null>(null);
  const [waitList, setWaitList] = useState<{ id: string; name: string }[]>([]);
  const [ctl, setCtl] = useState({ locked: !!meeting.locked, waiting: !!meeting.waiting_room });
  const [devs, setDevs] = useState<Devices>({ mic: [], cam: [], spk: [] });
  const [pickMic, setPickMic] = useState(''), [pickCam, setPickCam] = useState(''), [pickSpk, setPickSpk] = useState('');
  const pickRef = useRef<{ mic?: string; cam?: string }>({});
  const waitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joinGen = useRef(0);
  const [chat, setChat] = useState<Chat[]>([]);
  const [chatSaving, setChatSaving] = useState(false);
  const chatSavingRef = useRef(false);
  const pingSeen = useRef('');
  const [unread, setUnread] = useState(0);
  const [copied, setCopied] = useState(false);
  const [host, setHost] = useState(meeting.is_host);
  const [barOpen, setBarOpen] = useState(true);
  const [shareBusy, setShareBusy] = useState(false);
  const exitRef = useRef(onExit); exitRef.current = onExit;
  const joinedRef = useRef(onJoined); joinedRef.current = onJoined;
  const [canShare, setCanShare] = useState(false);
  const room = useRef<Room | null>(null);
  const previewRef = useRef<MediaStream | null>(null);
  const panelRef = useRef<typeof panel>(null);
  const raf = useRef(0);
  const lastBump = useRef(0);
  const chatId = useRef(0);
  const name = me?.name ?? (guestName.trim() || 'Guest');

  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'); }, []);
  useEffect(() => { panelRef.current = panel; if (panel === 'chat') setUnread(0); }, [panel]);
  // Room updates are coalesced, and speaking changes only count when the
  // set of speakers actually changes. ActiveSpeakersChanged fires many
  // times a second while anyone talks; re-rendering the room for each one
  // made the page feel like it was refreshing and broke phone typing.
  const speakersRef = useRef('');
  const bump = useCallback(() => {
    const now = Date.now();
    if (now - lastBump.current < 400) {
      if (!raf.current) raf.current = window.setTimeout(() => { raf.current = 0; lastBump.current = Date.now(); setTick((t) => t + 1); }, 400);
      return;
    }
    lastBump.current = now; setTick((t) => t + 1);
  }, []);
  const bumpSpeakers = useCallback((speakers: Participant[]) => {
    const key = speakers.map((p) => p.identity).sort().join(',');
    if (key === speakersRef.current) return;
    speakersRef.current = key; bump();
  }, [bump]);

  // The host learns who is waiting (and sees the lock and waiting-room switches if another host changes them).
  useEffect(() => {
    if (phase !== 'in' || !host) return;
    let off = false;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      const r = await meetingLive({ op: 'waiting', code }); if (off || !r.ok || !r.list) return;
      setWaitList((cur) => (JSON.stringify(cur) === JSON.stringify(r.list) ? cur : r.list!));
      if (r.locked !== undefined && r.waiting !== undefined) setCtl((cur) => (cur.locked === r.locked && cur.waiting === r.waiting ? cur : { locked: !!r.locked, waiting: !!r.waiting }));
    };
    void tick(); const t = setInterval(tick, 5000);
    return () => { off = true; clearInterval(t); };
  }, [phase, host, code]);

  // ---- lobby: preview your camera and microphone before anyone sees you ----
  const acquire = useCallback(async (video: boolean) => {
    stopStream(previewRef.current); previewRef.current = null; setPreview(null);
    try { const s = await getLocalMedia(video, pickRef.current); previewRef.current = s; setPreview(s); setError(''); void listDevices().then(setDevs); }
    catch (e) {
      if (video) { try { const s = await getLocalMedia(false, pickRef.current); previewRef.current = s; setPreview(s); setWantCam(false); setError(`${describeMediaError(e, true)} You can still join with audio only.`); return; } catch { /* fall through */ } }
      setError(describeMediaError(e, video));
    }
  }, []);
  useEffect(() => { if (phase === 'lobby' && !autoJoin) void acquire(true); }, [phase, acquire, autoJoin]);
  useEffect(() => () => { stopStream(previewRef.current); room.current?.disconnect(); if (raf.current) cancelAnimationFrame(raf.current); if (waitTimer.current) clearTimeout(waitTimer.current); if (raf.current) clearTimeout(raf.current); }, []);
  useEffect(() => { const md = navigator.mediaDevices; if (!md?.addEventListener) return; const h = () => void listDevices().then(setDevs); md.addEventListener('devicechange', h); return () => md.removeEventListener('devicechange', h); }, []);
  const pv = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (pv.current) { pv.current.srcObject = preview; if (preview) void pv.current.play().catch(() => { /* muted autoplay; join tap also starts it */ }); } }, [preview, phase]);
  const toggleLobbyMic = () => { const n = !wantMic; setWantMic(n); previewRef.current?.getAudioTracks().forEach((t) => { t.enabled = n; }); };
  const toggleLobbyCam = () => { const n = !wantCam; setWantCam(n); previewRef.current?.getVideoTracks().forEach((t) => { t.enabled = n; }); };

  // The same key request is repeated every few seconds while the host has not yet let this person in.
  const guestKey = () => { try { const k = `wk-${code}`; let v = sessionStorage.getItem(k); if (!v) { v = crypto.randomUUID(); sessionStorage.setItem(k, v); } return v; } catch { return crypto.randomUUID(); } };
  const join = async () => {
    if (!me && guestName.trim().length < 2) { setError('Enter your name to join.'); return; }
    setBusy(true); setError(''); const gen = joinGen.current;
    const r = await getMeetingToken(code, me ? undefined : guestName.trim(), me ? undefined : guestKey());
    if (gen !== joinGen.current) return; // the person cancelled while this request was in flight
    if (!r.ok && r.waiting) {
      stopStream(previewRef.current); previewRef.current = null; setPreview(null); setBusy(false); setPhase('waiting');
      waitTimer.current = setTimeout(() => { void join(); }, 3000); return;
    }
    if (!r.ok) {
      if (r.denied) { setNote(r.error); setPhase('left'); setBusy(false); return; }
      setError(r.error); setBusy(false); setPhase((ph) => (ph === 'waiting' ? 'lobby' : ph)); return;
    }
    setHost(r.isHost);
    stopStream(previewRef.current); previewRef.current = null; setPreview(null); // hand the devices over to the call
    const rm = new Room({
      adaptiveStream: true, dynacast: true,
      videoCaptureDefaults: { resolution: VideoPresets.h360, ...(pickRef.current.cam ? { deviceId: pickRef.current.cam } : {}) },
      publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360] },
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(pickRef.current.mic ? { deviceId: pickRef.current.mic } : {}) },
      ...(pickSpk ? { audioOutput: { deviceId: pickSpk } } : {}),
    });
    for (const ev of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted,
      RoomEvent.TrackPublished, RoomEvent.TrackUnpublished, RoomEvent.ParticipantAttributesChanged, RoomEvent.ParticipantNameChanged]) rm.on(ev, bump);
    rm.on(RoomEvent.ActiveSpeakersChanged, bumpSpeakers);
    rm.on(RoomEvent.LocalTrackPublished, (pub) => {
      if (pub.source === Track.Source.ScreenShare) { setShareBusy(false); setError(''); setNote('You are sharing your screen. Everyone in the meeting can see it.'); }
      bump();
    });
    rm.on(RoomEvent.LocalTrackUnpublished, (pub) => {
      if (pub.source === Track.Source.ScreenShare) { setShareBusy(false); setNote('Screen sharing stopped.'); }
      bump();
    });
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
      room.current = null; bump(); exitRef.current?.();
      if (reason === DisconnectReason.ROOM_DELETED) { setPhase('ended'); return; }
      setNote(reason === DisconnectReason.PARTICIPANT_REMOVED ? 'The host removed you from the meeting.' : reason === DisconnectReason.DUPLICATE_IDENTITY ? 'You joined this meeting from another window or device.' : reason === DisconnectReason.CLIENT_INITIATED ? '' : 'You were disconnected from the meeting.');
      setPhase('left');
    });
    try { await rm.connect(r.url, r.token); }
    catch { setError('Could not reach the call service. Check your connection and try again.'); setBusy(false); void acquire(true); return; }
    room.current = rm; setPhase('in'); setBusy(false); setNote(''); void listDevices().then(setDevs);
    joinedRef.current?.({ isHost: r.isHost, wantMic, wantCam, guestName: me ? undefined : guestName.trim() });
    if (me) void meetingLive({ op: 'context', code }).then((c) => { if (c.ok) joinedRef.current?.({ slug: c.slug, scope: c.scope, startsAt: c.startsAt, durationMin: c.durationMin }); }).catch(() => {});
    void rm.startAudio().catch(() => { /* needs a click: the Join button was one */ });
    try { await rm.localParticipant.setMicrophoneEnabled(wantMic); } catch (e) { setError(describeMediaError(e, false)); }
    if (wantCam) { try { await rm.localParticipant.setCameraEnabled(true); } catch (e) { setError(describeMediaError(e, true)); } }
    bump();
  };

  const autoTried = useRef(false);
  useEffect(() => {
    if (!autoJoin || autoTried.current) return;
    autoTried.current = true;
    void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin]);
  const rm = room.current, local = rm?.localParticipant;
  const leave = () => { exitRef.current?.(); rm?.disconnect(); };
  const cancelWait = () => { joinGen.current++; if (waitTimer.current) clearTimeout(waitTimer.current); waitTimer.current = null; setPhase('lobby'); setBusy(false); };
  const choose = async (kind: 'mic' | 'cam' | 'spk', id: string) => {
    if (kind === 'mic') setPickMic(id); else if (kind === 'cam') setPickCam(id); else setPickSpk(id);
    if (phase === 'lobby') { if (kind !== 'spk') { pickRef.current = { ...pickRef.current, [kind]: id }; void acquire(true); } return; }
    try { await rm?.switchActiveDevice(kind === 'mic' ? 'audioinput' : kind === 'cam' ? 'videoinput' : 'audiooutput', id); setError(''); }
    catch { setError('Could not switch to that device. It may be in use by another app.'); }
  };
  const setControl = async (change: { locked?: boolean; waiting?: boolean }) => { const r = await hostSetControls(code, change); if (r.ok) setCtl({ locked: !!r.locked, waiting: !!r.waiting }); else setError(r.error ?? ''); };
  const decide = async (id: string, admit: boolean) => { const r = await hostDecide(code, id, admit); setWaitList((w) => w.filter((x) => x.id !== id)); if (!r.ok) setNote(r.error ?? ''); };
  const toggleMic = async () => { try { await local?.setMicrophoneEnabled(!local.isMicrophoneEnabled); } catch (e) { setError(describeMediaError(e, false)); } bump(); };
  const toggleCam = async () => { try { await local?.setCameraEnabled(!local.isCameraEnabled); } catch (e) { setError(describeMediaError(e, true)); } bump(); };
  // Screen sharing: explicit capture/publish settings (readable text, no
  // simulcast layers shrinking it), a busy state, and a clear message for
  // every failure. Nothing fails silently: a blocked permission, a cancelled
  // picker and an unsupported browser each say what to do next. Stopping
  // from the browser's own bar is picked up by LocalTrackUnpublished.
  const toggleShare = async () => {
    if (!local || shareBusy) return;
    if (local.isScreenShareEnabled) {
      setShareBusy(true);
      try { await local.setScreenShareEnabled(false); setNote('Screen sharing stopped.'); }
      catch { setError('Could not stop screen sharing. Try the browser\'s own Stop sharing button.'); }
      setShareBusy(false); bump(); return;
    }
    if (!window.isSecureContext || typeof navigator.mediaDevices?.getDisplayMedia !== 'function') {
      setError('This browser cannot share its screen. Screen sharing works in Chrome or Edge on a computer; on this device you can still watch, talk and use chat.');
      return;
    }
    setShareBusy(true); setError(''); setNote('Choose what to share in the browser window that opens…');
    try {
      await local.setScreenShareEnabled(true,
        { audio: false, resolution: ScreenSharePresets.h1080fps15.resolution, contentHint: 'detail' },
        { screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 }, simulcast: false });
      if (!local.isScreenShareEnabled) throw new Error('not-published');
      setNote('You are sharing your screen. Everyone in the meeting can see it.');
    } catch (e) {
      const n = e instanceof DOMException ? e.name : '';
      setNote('');
      setError(n === 'NotAllowedError' || n === 'SecurityError'
        ? 'Screen sharing was blocked or cancelled. Press Share screen again and choose a screen or window, and allow sharing if the browser asks.'
        : n === 'NotSupportedError'
          ? 'This browser cannot share its screen. Screen sharing works in Chrome or Edge on a computer; on this device you can still watch, talk and use chat.'
          : n === 'NotReadableError' || n === 'AbortError'
            ? 'The screen could not be captured. Close anything else that is recording or sharing, then press Share screen again.'
            : 'Could not start screen sharing. Check your connection and press Share screen again.');
    }
    setShareBusy(false); bump();
  };
  const toggleHand = async () => { await local?.setAttributes({ hand: local.attributes?.hand === '1' ? '' : '1' }); bump(); };
  const sendChat = useCallback(async (raw: string): Promise<boolean> => {
    const text = raw.trim().slice(0, 500);
    const lp = room.current?.localParticipant;
    if (!text || !lp) return false;
    try {
      await lp.publishData(enc.encode(JSON.stringify({ t: 'chat', text })), { reliable: true });
      setChat((c) => [...c.slice(-199), { id: ++chatId.current, from: 'You', text, mine: true }]);
      if (chatSavingRef.current) void meetingLive({ op: 'chat-line', code, text });
      return true;
    } catch { setError('Your message was not sent.'); return false; }
  }, [code]);
  // Mirabel's confirmation, silently in the chat: she never joins or speaks,
  // but the room sees "Mirabel received your ping / is summarizing / done".
  const onPingStatus = useCallback((ping: PingInfo | null, saving: boolean) => {
    chatSavingRef.current = saving; setChatSaving(saving);
    if (!ping) return;
    const key = `${ping.id}:${ping.status}`;
    if (pingSeen.current === key) return;
    const first = pingSeen.current === '';
    pingSeen.current = key;
    if (first && ping.status === 'pending') return; // old ping from before joining: banner shows it, no chat line
    const text = pingLabel(ping);
    if (text) setChat((c) => [...c.slice(-199), { id: ++chatId.current, from: 'Mirabel', text, mine: false }]);
  }, []);
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Could not copy. Select the link and copy it.'); } };
  const muteAll = async () => { const r = await hostMuteAll(code); setError(r.ok ? '' : r.error ?? ''); if (r.ok) setNote(`Muted ${r.muted ?? 0} ${r.muted === 1 ? 'person' : 'people'}.`); };
  const remove = async (p: Participant) => { if (!window.confirm(`Remove ${p.name || 'this person'} from the meeting?`)) return; const r = await hostRemove(code, p.identity); if (!r.ok) setError(r.error ?? ''); };
  const endForAll = async () => {
    if (!window.confirm('End this meeting for everyone? The link will stop working.')) return;
    const r = await hostEndRoom(code); if (!r.ok) { setError(r.error ?? ''); return; }
    exitRef.current?.(); rm?.disconnect(); setPhase('ended');
  };

  const wrap: React.CSSProperties = { position: 'fixed', inset: 0, background: 'var(--bg)', color: 'var(--ink)', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' };
  const linkRow = (
    <div className="mtg-link">
      <code>{link}</code>
      <button className="pb" style={{ height: 36 }} onClick={copy} type="button">{copied ? 'Copied' : 'Copy link'}</button>
    </div>);


  // ---- minimized: floating live-meeting bar on every other workspace page ----
  // The call stays connected (audio keeps playing) while Samuel documents in
  // documents, tasks or decisions; leaving/ending is explicit only.
  if (minimized && (phase === 'in' || phase === 'waiting')) {
    const count = rm ? rm.remoteParticipants.size + 1 : 1;
    const micOn = !!local?.isMicrophoneEnabled, camOn = !!local?.isCameraEnabled;
    const wsLinks = slug ? [
      ['Documents', `/c/${slug}/documents`], ['Tasks', `/c/${slug}/tasks`], ['Decisions', `/c/${slug}/decisions`],
      ['My department', `/c/${slug}/department`], ['Overview', `/c/${slug}`],
    ] as const : general
      ? [['General meetings', '/hq/meetings'], ['Workspace', '/workspace']] as const
      : [['Workspace', '/workspace']] as const;
    return (
      <div className="mtg mtg-bar-wrap" role="region" aria-label={`Live meeting: ${meeting.title}`}>
        {rm && Array.from(rm.remoteParticipants.values()).map((p) => <Sound key={p.identity} p={p} />)}
        <div className="mtg-bar">
          <button type="button" className="mtg-bar-head" onClick={() => setBarOpen(!barOpen)} aria-expanded={barOpen}>
            <span className="mtg-chip live"><i />{phase === 'waiting' ? 'Waiting' : 'Live'}</span>
            <span className="mtg-bar-title">{meeting.title}</span>
            <BarClock joinedAt={joinedAt} startsAt={startsAt} durationMin={durationMin} waiting={phase === 'waiting'} />
            <span aria-hidden="true" style={{ color: 'var(--mut)' }}>{barOpen ? '▾' : '▸'}</span>
          </button>
          {barOpen && (
            <div className="mtg-bar-body">
              <div className="mtg-meta">
                <span><b>{count}</b> {count === 1 ? 'person' : 'people'} in the meeting</span>
                <span>{general ? 'General group meeting · ADITH general group' : meeting.company}</span>
                {conn === 'reconnecting' && <span style={{ color: 'var(--warn)' }}>Reconnecting…</span>}
              </div>
              <nav className="mtg-bar-links" aria-label="Workspace pages">
                {wsLinks.map(([label, href]) => <Link key={href} className="pill2" href={href}>{label}</Link>)}
              </nav>
              {me && <QuickDoc code={code} />}
              {me && phase === 'in' && <PingMirabel code={code} host={host} compact onStatus={onPingStatus} />}
              <div className="mtg-bar-actions">
                <Link className="pb pri" href={`/meet/${code}`} style={{ height: 38 }}>Back to meeting</Link>
                {phase === 'in' && <button className="pb" type="button" style={{ height: 38 }} aria-pressed={!micOn} onClick={toggleMic}>{micOn ? 'Mute' : 'Unmute'}</button>}
                {phase === 'in' && <button className="pb" type="button" style={{ height: 38 }} aria-pressed={!camOn} onClick={toggleCam}>{camOn ? 'Camera off' : 'Camera on'}</button>}
                {phase === 'waiting'
                  ? <button className="pb" type="button" style={{ height: 38, color: 'var(--no)' }} onClick={() => { exitRef.current?.(); cancelWait(); }}>Cancel</button>
                  : <button className="pb" type="button" style={{ height: 38, color: 'var(--no)' }} onClick={leave}>Leave</button>}
                {host && phase === 'in' && <button className="pb" type="button" style={{ height: 38, color: 'var(--no)' }} onClick={endForAll}>End for everyone</button>}
              </div>
            </div>)}
        </div>
      </div>);
  }
  if (minimized) return null; // lobby/left/ended never float over other pages

  if (phase === 'left' || phase === 'ended') return (
    <div className="mtg" style={{ ...wrap, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="mtg-notice">
      <span className="mtg-chip"><i />{general ? 'General group meeting' : meeting.company}</span>
      <h1 style={{ fontSize: 30, margin: 0 }}>{phase === 'ended' ? 'The meeting has ended' : 'You left the meeting'}</h1>
      {phase === 'left' && <p className="mut" style={{ margin: 0 }}>{note || 'You can come back with the same link while it is still open.'}</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        {phase === 'left' && <button className="pb pri" type="button" onClick={() => { setPhase('lobby'); setNote(''); setError(''); }}>Rejoin</button>}
        <a className="pb" href={me ? '/workspace' : '/'}>{me ? 'Back to the workspace' : 'Close'}</a></div>
      </div>
    </div>);

  if (phase === 'waiting') return (
    <div className="mtg" style={{ ...wrap, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="mtg-notice">
      <span className="mtg-chip soon"><i />Waiting room</span>
      <div className="mono mut">{general ? 'General group meeting · ADITH general group' : meeting.company}</div>
      <h1 style={{ fontSize: 30, margin: 0 }}>{meeting.title}</h1>
      <p role="status" style={{ margin: 0 }}>Waiting for the host to let you in…</p>
      <p className="mut" style={{ margin: 0, fontSize: 14, maxWidth: 420 }}>Keep this page open. You will join automatically as soon as you are admitted.</p>
      <button className="pb" type="button" onClick={cancelWait}>Cancel</button>
      </div>
    </div>);

  const picker = (kind: 'mic' | 'cam' | 'spk', label: string, list: MediaDeviceInfo[], value: string) => list.length === 0 ? null : (
    <div style={{ display: 'grid', gap: 6 }}>
      <label className="mono mut" htmlFor={`dev-${kind}`}>{label}</label>
      <select id={`dev-${kind}`} className="in" style={{ height: 40, fontSize: 14 }} value={value} onChange={(e) => void choose(kind, e.target.value)}>
        <option value="">Default</option>{list.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${list.indexOf(d) + 1}`}</option>)}</select>
    </div>);

  if (phase === 'lobby') return (
    <div className="mtg" style={{ ...wrap, overflowY: 'auto', padding: 20 }}>
      <div className="mtg-room" style={{ display: 'grid', gap: 26, gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px,100%), 1fr))', alignItems: 'center' }}>
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: 'var(--mtg-in)', border: '1px solid var(--mtg-bd2)', boxShadow: 'var(--mtg-sh)', aspectRatio: '4 / 3', display: 'grid', placeItems: 'center' }}>
            <video ref={pv} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: preview?.getVideoTracks().length && wantCam ? 'block' : 'none' }} />
            {!(preview?.getVideoTracks().length && wantCam) && <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 24, background: 'var(--ac)', color: 'var(--acink)' }}>{initials(name)}</div>}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="pb" type="button" aria-pressed={!wantMic} onClick={toggleLobbyMic} disabled={!preview}>{wantMic ? 'Mute' : 'Unmute'}</button>
            <button className="pb" type="button" aria-pressed={!wantCam} onClick={toggleLobbyCam} disabled={!preview?.getVideoTracks().length}>{wantCam ? 'Turn camera off' : 'Turn camera on'}</button>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14 }}>
          <div><span className="mtg-chip live"><i />{general ? 'General group meeting' : meeting.company}</span><h1 style={{ fontSize: 32, margin: '14px 0 0', letterSpacing: '-.02em' }}>{meeting.title}</h1></div>
          {me ? <p className="mut" style={{ margin: 0, fontSize: 14 }}>Joining as {me.name}.</p> : (
            <div style={{ display: 'grid', gap: 6 }}>
              <label className="mono mut" htmlFor="gname">Your name</label>
              <input id="gname" className="in" value={guestName} maxLength={60} autoComplete="name" onChange={(e) => setGuestName(e.target.value)} placeholder="So the others know who you are" />
              <span className="mut" style={{ fontSize: 12 }}>You are joining as a guest.{guestsAllowed ? ' The host will see your name.' : ''}</span>
            </div>)}
          {(devs.mic.length > 1 || devs.cam.length > 1) && <details><summary className="pb" style={{ height: 38 }}>Choose devices</summary><div style={{ display: 'grid', gap: 10, marginTop: 10 }}>{picker('mic', 'Microphone', devs.mic, pickMic)}{picker('cam', 'Camera', devs.cam, pickCam)}{canPickSpeaker() && picker('spk', 'Speaker', devs.spk, pickSpk)}</div></details>}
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
    <div className="mtg" style={wrap}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--mtg-bd)', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 200px', minWidth: 0 }}><div style={{ fontSize: 17, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{meeting.title}</div><div className="mut" style={{ fontSize: 12 }}>{general ? 'General group meeting · ADITH general group' : meeting.company} · {total} {total === 1 ? 'person' : 'people'}{sharing ? ' · You are sharing your screen' : ''}</div></div>
        {pages > 1 && !sharer && <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><button className="pb" style={{ height: 34 }} type="button" onClick={() => setPage(Math.max(0, pg - 1))} disabled={pg === 0} aria-label="Previous page">‹</button><span className="mut">{pg + 1} / {pages}</span><button className="pb" style={{ height: 34 }} type="button" onClick={() => setPage(Math.min(pages - 1, pg + 1))} disabled={pg >= pages - 1} aria-label="Next page">›</button></div>}
        <button className="pb" style={{ height: 36 }} type="button" onClick={copy}>{copied ? 'Link copied' : 'Copy meeting link'}</button>
      </header>
      {me && (
        <nav aria-label="Workspace pages — the meeting stays live" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '10px 18px', borderBottom: '1px solid var(--mtg-bd)' }} className="mtg">
          <span className="mono mut">Document while you meet</span>
          {(slug ? [['Documents', `/c/${slug}/documents`], ['Tasks', `/c/${slug}/tasks`], ['Decisions', `/c/${slug}/decisions`], ['My department', `/c/${slug}/department`], ['Overview', `/c/${slug}`]] as const : general ? [['General meetings', '/hq/meetings'], ['Workspace', '/workspace']] as const : [['Workspace', '/workspace']] as const)
            .map(([label, href]) => <Link key={href} className="pill2" href={href}>{label}</Link>)}
          <span className="mut" style={{ fontSize: 12.5 }}>Opening a page keeps you in the meeting — it follows you as a live bar.</span>
        </nav>)}
      {conn === 'reconnecting' && <p role="status" style={{ margin: 0, padding: '8px 18px', background: 'var(--gh)', color: 'var(--warn)', fontSize: 14 }}>Connection lost. Reconnecting…</p>}
      {(error || note) && <p role={error ? 'alert' : 'status'} style={{ color: error ? 'var(--no)' : 'var(--ac)', margin: '8px 18px 0', fontSize: 14 }}>{error || note}</p>}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <main className={sharer ? 'mtg-stage' : undefined} style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: 14, display: 'grid', gap: 12, alignContent: 'start', ...(sharer ? {} : { gridTemplateColumns: cols }) }}>
          {sharer && <div className="mtg-stage-screen"><Tile p={sharer} screen big speaking={false} hand={false} micOn={sharer.isMicrophoneEnabled} camOn={sharer.isCameraEnabled} /></div>}
          {sharing && local && (
            <div className="mtg-panel" style={{ gridColumn: '1 / -1', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }} role="status">
              <div style={{ width: 180, maxWidth: '45vw', flex: 'none' }}><Tile p={local} screen speaking={false} hand={false} micOn={mic} camOn={cam} /></div>
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <b style={{ fontWeight: 500 }}>You are sharing your screen</b>
                <div className="mut" style={{ fontSize: 13, marginTop: 4 }}>Everyone in the meeting can see it, exactly as shown here.</div>
              </div>
              <button className="pb" type="button" onClick={toggleShare} disabled={shareBusy} style={{ color: 'var(--no)' }}>{shareBusy ? 'Stopping…' : 'Stop sharing'}</button>
            </div>)}
          {sharer ? <div className="mtg-stage-people">{visible.map((p) => <Tile key={p.identity} p={p} speaking={p.isSpeaking} hand={p.attributes?.hand === '1'} micOn={p.isMicrophoneEnabled} camOn={p.isCameraEnabled} />)}</div> : visible.map((p) => <Tile key={p.identity} p={p} speaking={p.isSpeaking} hand={p.attributes?.hand === '1'} micOn={p.isMicrophoneEnabled} camOn={p.isCameraEnabled} />)}
        </main>
        {panel && (
          <aside aria-label={panel === 'chat' ? 'Chat' : panel === 'devices' ? 'Devices' : 'People'} style={{ width: 'min(340px, 85vw)', borderLeft: '1px solid var(--mtg-bd)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--mtg-bd)' }}><b style={{ fontWeight: 500 }}>{panel === 'chat' ? 'Chat' : panel === 'devices' ? 'Devices' : `People (${total})`}</b><button className="pb" style={{ height: 30 }} type="button" onClick={() => setPanel(null)}>Close</button></div>
            {panel === 'devices' ? (
              <div style={{ display: 'grid', gap: 14, padding: 16, alignContent: 'start', overflowY: 'auto', flex: 1 }}>
                {picker('mic', 'Microphone', devs.mic, pickMic || (rm?.getActiveDevice('audioinput') ?? ''))}
                {picker('cam', 'Camera', devs.cam, pickCam || (rm?.getActiveDevice('videoinput') ?? ''))}
                {canPickSpeaker() && picker('spk', 'Speaker', devs.spk, pickSpk || (rm?.getActiveDevice('audiooutput') ?? ''))}
                {devs.mic.length + devs.cam.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 0 }}>No devices were found.</p>}
                <p className="mut" style={{ fontSize: 12, margin: 0 }}>Plugged in something new? It appears here by itself.</p>
              </div>
            ) : panel === 'people' ? (
              <div style={{ overflowY: 'auto', padding: '6px 16px', flex: 1 }}>
                {host && <div style={{ display: 'grid', gap: 8, margin: '8px 0 12px' }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="pb" style={{ height: 34 }} type="button" onClick={muteAll}>Mute everyone</button>
                    <button className="pb" style={{ height: 34, ...btn(ctl.locked) }} type="button" aria-pressed={ctl.locked} onClick={() => setControl({ locked: !ctl.locked })}>{ctl.locked ? 'Locked' : 'Lock meeting'}</button>
                    <button className="pb" style={{ height: 34, ...btn(ctl.waiting) }} type="button" aria-pressed={ctl.waiting} onClick={() => setControl({ waiting: !ctl.waiting })}>{ctl.waiting ? 'Waiting room on' : 'Waiting room off'}</button></div>
                  <span className="mut" style={{ fontSize: 12 }}>{ctl.locked ? 'Nobody new can join until you unlock.' : ctl.waiting ? 'New people wait until you let them in.' : 'Anyone allowed by the link can join.'}</span>
                  {waitList.length > 0 && <div style={{ display: 'grid', gap: 6, marginTop: 4 }}><div className="mono mut">Waiting ({waitList.length})</div>
                    {waitList.map((w) => <div key={w.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span>
                      <button className="pb pri" style={{ height: 30, padding: '0 12px', fontSize: 12 }} type="button" onClick={() => decide(w.id, true)}>Admit</button>
                      <button className="pb" style={{ height: 30, padding: '0 12px', fontSize: 12 }} type="button" onClick={() => decide(w.id, false)}>Deny</button></div>)}</div>}
                </div>}
                {everyone.map((p) => <div key={p.identity} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '9px 0', borderTop: '1px solid var(--mtg-bd)', fontSize: 14 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || p.identity}{p.isLocal ? ' (you)' : ''}</span>
                  {p.attributes?.hand === '1' && <span className="mtg-chip">Hand up</span>}<span className="mtg-chip">{p.isMicrophoneEnabled ? 'Mic on' : 'Muted'}</span>
                  {host && !p.isLocal && <button className="pb" style={{ height: 28, padding: '0 10px', fontSize: 12 }} type="button" onClick={() => remove(p)}>Remove</button>}</div>)}
              </div>
            ) : <ChatPanel chat={chat} onSend={sendChat} saving={chatSaving} />}
          </aside>)}
      </div>
      {remotes.map((p) => <Sound key={p.identity} p={p} />)}
      {me && (
        <div style={{ padding: '10px 14px 0' }}>
          <PingMirabel code={code} host={host} onStatus={onPingStatus} />
        </div>)}
      <footer style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', padding: '12px 14px', borderTop: '1px solid var(--mtg-bd)' }}>
        <button className="pb" type="button" aria-pressed={!mic} onClick={toggleMic} style={btn(!mic)}>{mic ? 'Mute' : 'Unmute'}</button>
        <button className="pb" type="button" aria-pressed={!cam} onClick={toggleCam} style={btn(!cam)}>{cam ? 'Turn camera off' : 'Turn camera on'}</button>
        {canShare ? <button className="pb" type="button" aria-pressed={sharing} onClick={toggleShare} disabled={shareBusy} style={btn(sharing)}>{shareBusy ? (sharing ? 'Stopping…' : 'Starting share…') : sharing ? 'Stop sharing' : 'Share screen'}</button> : <span className="mut" style={{ alignSelf: 'center', fontSize: 12, maxWidth: 260 }}>Screen sharing needs Chrome or Edge on a computer. You can still watch a shared screen here.</span>}
        <button className="pb" type="button" aria-pressed={hand} onClick={toggleHand} style={btn(hand)}>{hand ? 'Lower hand' : 'Raise hand'}</button>
        <button className="pb" type="button" onClick={() => setPanel(panel === 'people' ? null : 'people')} style={btn(panel === 'people')}>People ({total}){host && waitList.length > 0 ? ` · ${waitList.length} waiting` : ''}</button>
        <button className="pb" type="button" onClick={() => { setPanel(panel === 'devices' ? null : 'devices'); void listDevices().then(setDevs); }} style={btn(panel === 'devices')}>Devices</button>
        <button className="pb" type="button" onClick={() => setPanel(panel === 'chat' ? null : 'chat')} style={btn(panel === 'chat')}>Chat{unread > 0 ? ` (${unread})` : ''}</button>
        <button className="pb" type="button" onClick={leave} style={{ color: 'var(--no)' }}>Leave</button>
        {host && <button className="pb" type="button" onClick={endForAll} style={{ color: 'var(--no)' }}>End for everyone</button>}
      </footer>
    </div>
  );
}
