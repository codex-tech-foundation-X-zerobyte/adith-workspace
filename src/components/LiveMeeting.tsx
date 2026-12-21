'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import MeetingRoom from '@/components/MeetingRoom';
import { clearLiveMeeting, readLiveMeeting, writeLiveMeeting, type LiveMeeting } from '@/lib/liveMeeting';

// Keeps the meeting call mounted in the root layout, so moving around the
// workspace (documents, tasks, decisions, departments) never leaves the
// meeting. On the meeting page the room is full screen; everywhere else it
// shrinks to the floating bar. A reload reconnects from the saved descriptor.
type Ctx = { register: (m: LiveMeeting) => void };
const LiveCtx = createContext<Ctx>({ register: () => {} });

// The /meet/[code] page registers its meeting here instead of rendering the
// room itself; the provider renders it full screen while on that path.
export function MeetGate({ meeting }: { meeting: LiveMeeting }) {
  const { register } = useContext(LiveCtx);
  const key = `${meeting.code}|${meeting.me?.id ?? 'guest'}`;
  const ref = useRef('');
  useEffect(() => {
    if (ref.current === key) return;
    ref.current = key;
    register(meeting);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

export default function LiveMeetingProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const [active, setActive] = useState<LiveMeeting | null>(null);
  const [restored, setRestored] = useState(false);
  const activeRef = useRef<LiveMeeting | null>(null);
  activeRef.current = active;

  // Reload mid-meeting: reconnect to the saved room.
  useEffect(() => {
    const saved = readLiveMeeting();
    if (saved && !activeRef.current) setActive(saved);
    setRestored(true);
  }, []);

  const register = useCallback((m: LiveMeeting) => {
    const cur = activeRef.current;
    if (cur && cur.code === m.code && cur.joined) return; // already in this call; keep it
    setActive(m);
  }, []);

  const onJoined = useCallback((patch: Partial<LiveMeeting>) => {
    setActive((cur) => {
      if (!cur) return cur;
      const next = { ...cur, ...patch, joined: true, joinedAt: cur.joinedAt ?? Date.now() };
      writeLiveMeeting(next);
      return next;
    });
  }, []);

  // Leaving/ending/being removed is explicit: forget the saved room. The
  // room screen stays up while on the meeting page so Rejoin still works.
  const onExit = useCallback(() => {
    clearLiveMeeting();
    setActive((cur) => (cur ? { ...cur, joined: false, joinedAt: undefined } : cur));
  }, []);

  const onMeetPage = active ? pathname === `/meet/${active.code}` : false;

  // Walked away before joining (still in the lobby): drop the room so the
  // camera preview does not stay on behind other pages.
  useEffect(() => {
    if (active && !active.joined && !onMeetPage && restored) setActive(null);
  }, [active, onMeetPage, restored]);

  return (
    <LiveCtx.Provider value={{ register }}>
      {children}
      {active && (onMeetPage || active.joined) && (
        <MeetingRoom
          key={active.code}
          code={active.code}
          meeting={{ id: '', title: active.title, company: active.company, scope: active.scope, is_host: active.isHost, access: 'link' }}
          me={active.me}
          guestsAllowed={active.guestsAllowed}
          link={active.link}
          minimized={!onMeetPage}
          autoJoin={active.joined}
          initialGuestName={active.guestName}
          initialMic={active.wantMic}
          initialCam={active.wantCam}
          slug={active.slug}
          scope={active.scope}
          joinedAt={active.joinedAt}
          startsAt={active.startsAt}
          durationMin={active.durationMin}
          onJoined={onJoined}
          onExit={onExit}
        />
      )}
    </LiveCtx.Provider>
  );
}
