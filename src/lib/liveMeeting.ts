// The live meeting a person is currently in, kept across pages and reloads.
// The meeting record itself lives in the database; this only remembers which
// room to reconnect to, so navigating the workspace never drops the call.
export type LiveMeeting = {
  code: string;
  title: string;
  company: string;
  slug?: string; // company workspace slug, for navigation links
  scope?: string; // 'general' = general group meeting (ADITH general group, no company)
  isHost: boolean;
  me: { id: string; name: string } | null; // null = guest
  guestName?: string;
  guestsAllowed: boolean;
  link: string;
  joined: boolean; // true once actually in the call; only then does the bar follow across pages
  joinedAt?: number;
  startsAt?: string;
  durationMin?: number;
  wantMic: boolean;
  wantCam: boolean;
};

const KEY = 'adith-live-meeting';

export function readLiveMeeting(): LiveMeeting | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as LiveMeeting;
    return m && typeof m.code === 'string' && m.joined ? m : null;
  } catch { return null; }
}

export function writeLiveMeeting(m: LiveMeeting) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage unavailable */ }
}

export function clearLiveMeeting() {
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
