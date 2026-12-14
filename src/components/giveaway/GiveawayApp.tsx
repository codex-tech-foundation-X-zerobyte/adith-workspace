'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import { joinWaitlist } from '@/app/(site)/giveaway/actions';
import { signInWithAdith as startAdithSignIn, loadAdithSession, clearAdithSession, type AdithSession } from '@/lib/adith-id';

// ADITH launch waitlist + giveaway, merged into the workspace site.
// Waitlist joins are saved server-side (giveaway_waitlist); points, tasks and the
// card game are client-side for now. Launch: Sunday 10 January 2027, live online.

const LAUNCH = new Date('2027-01-10T12:00:00+01:00').getTime();
const PICK_COST = 50;

const TASKS = [
  { id: 'waitlist', label: 'Join the launch waitlist', points: 100, hint: 'Automatic when you sign up on the Join page' },
  { id: 'ig', label: 'Follow @sephrytech on Instagram', points: 50, url: 'https://instagram.com/sephrytech', cta: 'Open Instagram' },
  { id: 'tiktok', label: 'Follow @sephrytech on TikTok', points: 50, url: 'https://www.tiktok.com/@sephrytech', cta: 'Open TikTok' },
  { id: 'whatsapp', label: 'Join the WhatsApp Channel', points: 50, url: 'https://whatsapp.com/channel/0029Vb7uHKPLo4hdqdtZL72f', cta: 'Open WhatsApp' },
  { id: 'x', label: 'Follow @sephrytech on X', points: 30, url: 'https://x.com/sephrytech', cta: 'Open X' },
  { id: 'share', label: 'Share the launch flyer with 2 friends', points: 70 },
  { id: 'daily', label: 'Daily check-in', points: 20, daily: true },
] as const;

const PRIZES = [
  { label: '₦1,000 Airtime', kind: 'airtime', amount: 1000 },
  { label: '₦500 Airtime', kind: 'airtime', amount: 500 },
  { label: '₦500 Airtime', kind: 'airtime', amount: 500 },
  { label: '₦200 Airtime', kind: 'airtime', amount: 200 },
  { label: '₦200 Airtime', kind: 'airtime', amount: 200 },
  { label: '₦100 Airtime', kind: 'airtime', amount: 100 },
  { label: '₦100 Airtime', kind: 'airtime', amount: 100 },
  { label: '1 Month Zerøbyte Free', kind: 'zerobyte', amount: 0 },
  { label: 'Try Again', kind: 'none', amount: 0 },
  { label: 'Try Again', kind: 'none', amount: 0 },
  { label: 'Try Again', kind: 'none', amount: 0 },
  { label: 'Try Again', kind: 'none', amount: 0 },
] as const;

const SOCIALS: [string, string][] = [
  ['Instagram', 'https://instagram.com/sephrytech'],
  ['TikTok', 'https://www.tiktok.com/@sephrytech'],
  ['WhatsApp Channel', 'https://whatsapp.com/channel/0029Vb7uHKPLo4hdqdtZL72f'],
  ['X', 'https://x.com/sephrytech'],
  ['Sephry Tech', 'https://sephry-tech.vercel.app'],
];

type User = { name: string; email: string; phone: string; joinedAt: string };
type Win = { label: string; code: string | null; at: string };
type Pin = { amount: number; pin: string; used: boolean; winner?: string; addedAt: string };
export type GiveawayView = 'home' | 'join' | 'tasks' | 'play' | 'winners';

const load = <T,>(k: string, d: T): T => {
  try { const v = localStorage.getItem('adith-giveaway:' + k); return v ? (JSON.parse(v) as T) : d; } catch { return d; }
};
const save = (k: string, v: unknown) => { try { localStorage.setItem('adith-giveaway:' + k, JSON.stringify(v)); } catch { /* private mode */ } };
const shuffle = <T,>(a: readonly T[]): T[] => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map((x) => x[1]);

function useCountdown() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const diff = Math.max(0, LAUNCH - (now ?? LAUNCH));
  return { days: Math.floor(diff / 864e5), hours: Math.floor(diff / 36e5) % 24, mins: Math.floor(diff / 6e4) % 60, secs: Math.floor(diff / 1e3) % 60 };
}

const LINKS: [GiveawayView, string, string][] = [
  ['home', 'Home', '/giveaway'], ['join', 'Join', '/giveaway/join'], ['tasks', 'Tasks', '/giveaway/tasks'],
  ['play', 'Play', '/giveaway/play'], ['winners', 'Winners', '/giveaway/winners'],
];

export default function GiveawayApp({ view }: { view: GiveawayView }) {
  const cd = useCountdown();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [points, setPoints] = useState(0);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [wins, setWins] = useState<Win[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [deck, setDeck] = useState(() => shuffle(PRIZES));
  const [picked, setPicked] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [adith, setAdith] = useState<AdithSession | null>(null);

  useEffect(() => {
    const session = loadAdithSession();
    setAdith(session);
    if (session) setForm((f) => ({ ...f, name: f.name || session.name || '', email: f.email || session.email || '' }));
    setUser(load<User | null>('user', null));
    setPoints(load('points', 0));
    setDone(load('done', {}));
    setWins(load('wins', []));
    setPins(load('pins', []));
    setReady(true);
  }, []);
  useEffect(() => { if (ready) save('points', points); }, [points, ready]);
  useEffect(() => { if (ready) save('done', done); }, [done, ready]);
  useEffect(() => { if (ready) save('wins', wins); }, [wins, ready]);
  useEffect(() => { if (ready) save('pins', pins); }, [pins, ready]);

  async function signInWithAdith() {
    if (adith) {
      clearAdithSession(); setAdith(null);
      setMsg('Signed out of ADITH on this device. Your waitlist seat and points stay saved here.');
      return;
    }
    setMsg('Taking you to ADITH ID to sign in…');
    try { await startAdithSignIn(); }
    catch { setMsg('Could not reach ADITH ID just now. Join the waitlist below and try sign-in again in a minute — your points carry over.'); }
  }
  const adithBtnLabel = adith ? `Signed in as ${(adith.name || adith.email || 'ADITH member').split(' ')[0]} · Sign out` : 'Sign in with ADITH';

  async function onJoin(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) {
      setMsg('Enter your name and a valid email to join the waitlist.'); return;
    }
    setBusy(true);
    const res = await joinWaitlist(form.name, form.email, form.phone);
    setBusy(false);
    if (!res.ok) { setMsg(res.error ?? 'Please try again.'); return; }
    const u: User = { name: form.name.trim(), email: form.email.trim().toLowerCase(), phone: form.phone.trim(), joinedAt: new Date().toISOString() };
    setUser(u); save('user', u);
    if (!done.waitlist) { setDone((d) => ({ ...d, waitlist: true })); setPoints((p) => p + 100); }
    setMsg(res.already
      ? `Welcome back, ${u.name.split(' ')[0]}! That email is already on the launch waitlist. Head to Tasks to earn more, then Play.`
      : `Welcome, ${u.name.split(' ')[0]}! You are on the launch waitlist with 100 points. Head to Tasks to earn more, then Play.`);
  }

  function claimTask(t: (typeof TASKS)[number]) {
    if (!user) { setMsg('Join the waitlist first — then tasks earn you points.'); return; }
    const today = new Date().toISOString().slice(0, 10);
    const key = 'daily' in t && t.daily ? `${t.id}:${today}` : t.id;
    if (done[key]) { setMsg('Already claimed. Come back tomorrow for the daily check-in.'); return; }
    if ('url' in t && t.url) window.open(t.url, '_blank', 'noopener');
    setDone((d) => ({ ...d, [key]: true })); setPoints((p) => p + t.points);
    setMsg(`+${t.points} points — ${t.label}.`);
  }

  function pickCard(i: number) {
    if (!user) { setMsg('Join the waitlist first to play.'); return; }
    if (picked !== null) return;
    if (points < PICK_COST) { setMsg(`You need ${PICK_COST} points to pick a card. Complete tasks to earn more.`); return; }
    setPoints((p) => p - PICK_COST); setPicked(i);
    const prize = deck[i];
    if (prize.kind !== 'none') {
      let code: string | null = null;
      if (prize.kind === 'airtime') {
        const idx = pins.findIndex((p) => p.amount === prize.amount && !p.used);
        if (idx >= 0) { code = pins[idx].pin; setPins((ps) => ps.map((p, j) => (j === idx ? { ...p, used: true, winner: user.email } : p))); }
      }
      setWins((w) => [{ label: prize.label, code, at: new Date().toISOString() }, ...w]);
      setMsg(code
        ? `You won ${prize.label}! Your recharge PIN is on the Winners page — load it now, it is yours alone.`
        : `You won ${prize.label}! The team will send your prize to ${user.email}.`);
    } else setMsg('That card was empty. Earn more points and pick again — cards reshuffle every round.');
  }

  const msgBox = msg ? <p className="gv-msg" role="status">{msg}</p> : null;

  let body: React.ReactNode;
  if (view === 'join') body = (<>
    <div className="gv-head"><p className="gv-kicker">Launch Waitlist</p><h1>Your seat for <span className="gv-grad">10 January</span></h1>
      <p className="gv-sub">Join the waitlist to reserve your place at the ADITH launch livestream — and unlock the giveaway.</p></div>
    {msgBox}
    <section className="gv-card">
      {user ? (<div style={{ textAlign: 'center' }}>
        <h2>You are in, {user.name.split(' ')[0]}</h2>
        <p className="mut">{user.email} — seat reserved for Sunday 10 January 2027, live online with the founders and guest speakers.</p>
        <div className="gv-cta"><Link className="btn pri" href="/giveaway/tasks">Earn points</Link><Link className="btn" href="/giveaway/play">Pick a card</Link></div>
      </div>) : (
        <form onSubmit={onJoin} className="gv-form">
          <input placeholder="Your name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input placeholder="Email address" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input placeholder="WhatsApp number (for prizes)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <button className="btn pri" type="submit" disabled={busy}>{busy ? 'Saving your seat…' : 'Join waitlist · +100 points'}</button>
          <button className="btn" type="button" onClick={signInWithAdith}>{adithBtnLabel}</button>
        </form>)}
    </section>
  </>);
  else if (view === 'tasks') body = (<>
    <div className="gv-head"><p className="gv-kicker">Earn Points</p><h1>Complete tasks, <span className="gv-grad">stack points</span></h1>
      <p className="gv-sub">Every task brings you closer to the cards. Follow the profiles, join the channel, check in daily.</p></div>
    {msgBox}
    <section className="gv-card"><div className="gv-tasks">
      {TASKS.map((t) => {
        const today = new Date().toISOString().slice(0, 10);
        const isDone = done['daily' in t && t.daily ? `${t.id}:${today}` : t.id];
        return (<div className="gv-task" key={t.id}>
          <div><b>{t.label}</b>
            {'url' in t && t.url && <span className="gv-small"><a href={t.url} target="_blank" rel="noreferrer">{t.cta} ↗</a></span>}
            {'hint' in t && t.hint && <span className="mut gv-small">{t.hint}</span>}</div>
          <button className="btn gv-btn-small" disabled={!!isDone} onClick={() => claimTask(t)}>{isDone ? 'Done' : `+${t.points} pts`}</button>
        </div>);
      })}
    </div>
    <div className="gv-cta"><Link className="btn pri" href="/giveaway/play">Play the card game →</Link></div></section>
  </>);
  else if (view === 'play') body = (<>
    <div className="gv-head"><p className="gv-kicker">The Card Game</p><h1>Pick a card, <span className="gv-grad">win airtime</span></h1>
      <p className="gv-sub">Each pick costs {PICK_COST} points. Behind the cards: airtime up to ₦1,000 and free Zerøbyte months. Pick right and it is yours — pick empty and it is gone.</p></div>
    {msgBox}
    <section className="gv-card">
      <div className="gv-deck">
        {deck.map((p, i) => (
          <button key={i} className={`gv-pcard ${picked === i ? (p.kind === 'none' ? 'lost' : 'won') : ''} ${picked !== null && picked !== i ? 'dim' : ''}`}
            onClick={() => pickCard(i)} disabled={picked !== null} aria-label={`Card ${i + 1}`}>
            {picked === i ? <span>{p.label}</span> : <span className="gv-back"><Logo size={30} /></span>}
          </button>))}
      </div>
      <div className="gv-cta">
        {picked !== null && <button className="btn pri" onClick={() => { setDeck(shuffle(PRIZES)); setPicked(null); setMsg('New round — cards reshuffled. Pick wisely!'); }}>Play again — reshuffle</button>}
        <Link className="btn" href="/giveaway/tasks">Earn more points</Link>
        <Link className="btn" href="/giveaway/winners">My wins</Link>
      </div>
    </section>
  </>);
  else if (view === 'winners') body = (<>
    <div className="gv-head"><p className="gv-kicker">Winners &amp; Rules</p><h1>Your <span className="gv-grad">wins</span></h1></div>
    {msgBox}
    <section className="gv-card">
      {wins.length === 0
        ? <p className="mut" style={{ textAlign: 'center' }}>No wins yet — your prizes will appear here. <Link href="/giveaway/play" style={{ color: 'var(--ac)' }}>Pick a card →</Link></p>
        : <div className="gv-wins">{wins.map((w, i) => (
          <p key={i}><b>{w.label}</b>{w.code ? <> — PIN: <code>{w.code}</code></> : ' — team will send it to you'} <span className="mut gv-small-inline">{new Date(w.at).toLocaleString()}</span></p>))}</div>}
    </section>
    <section className="gv-card gv-rules"><h2>Rules</h2><ul>
      <li>One account per person. Duplicate or fake accounts lose their prizes.</li>
      <li>Airtime PINs are loaded by the ADITH team into the prize pool — when you win one, it is yours alone.</li>
      <li>ADITH will <b>never</b> ask you to pay anything to claim a prize. Anyone asking for payment is a scammer.</li>
      <li>Biggest prizes drop during the live launch on 10 January 2027 — be present to win them.</li>
    </ul></section>
  </>);
  else body = (<>
    <section className="gv-hero">
      <p className="gv-kicker">Official Launch Giveaway</p>
      <h1>We are officially <span className="gv-grad">opening</span> —<br />and giving back.</h1>
      <p className="gv-sub">ADITH declares itself open live online on <b>Sunday 10 January 2027</b>. Join the waitlist, complete tasks, earn points and pick a card to win airtime and more. Founders, guest speakers and you — live.</p>
      <div className="gv-count">
        {([['Days', cd.days], ['Hours', cd.hours], ['Mins', cd.mins], ['Secs', cd.secs]] as const).map(([l, v]) => (
          <div className="gv-cbox" key={l}><b>{String(v).padStart(2, '0')}</b><span>{l}</span></div>))}
      </div>
      <div className="gv-cta">
        <Link className="btn pri" href="/giveaway/join">{user ? 'You are on the waitlist' : 'Join the waitlist'}</Link>
        <Link className="btn" href="/giveaway/play">Pick a card</Link>
        <button className="btn" onClick={signInWithAdith}>{adithBtnLabel}</button>
      </div>
      {msgBox}
    </section>
    <div className="gv-steps">
      <div className="gv-step"><div className="gv-n">01</div><h3>Join the waitlist</h3><p className="mut">Reserve your seat for the launch livestream and get 100 points free.</p></div>
      <div className="gv-step"><div className="gv-n">02</div><h3>Complete tasks</h3><p className="mut">Follow @sephrytech, join the WhatsApp Channel, share the flyer — points for every task.</p></div>
      <div className="gv-step"><div className="gv-n">03</div><h3>Pick a card</h3><p className="mut">Spend points to pick from 12 shuffled cards. Airtime up to ₦1,000 hides behind them.</p></div>
    </div>
  </>);

  return (
    <main className="gv">
      <div className="gv-subnav">
        <nav className="gv-links" aria-label="Waitlist and giveaway">
          {LINKS.map(([v, l, h]) => <Link key={v} href={h} className={view === v ? 'on' : ''}>{l}</Link>)}
        </nav>
        <span className="btn gv-btn-small gv-pts"><b>{points}</b>&nbsp;pts{user ? ` · ${user.name.split(' ')[0]}` : ''}</span>
      </div>
      {body}
      <div className="gv-socials">{SOCIALS.map(([l, u]) => <a key={l} href={u} target="_blank" rel="noreferrer">{l}</a>)}</div>
      <p className="gv-footnote">INNOVATE · BUILD · GROW — Sephry Tech · Sterling Technologies · Rizzbase · <Link href="/giveaway/admin">Team admin</Link></p>
    </main>
  );
}

export function GiveawayAdmin() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pins, setPins] = useState<Pin[]>([]);
  const [pinText, setPinText] = useState('');
  const [msg, setMsg] = useState('');
  const [wins, setWins] = useState<Win[]>([]);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    setAuthed(sessionStorage.getItem('adith-admin') === '1');
    setPins(load('pins', [])); setWins(load('wins', [])); setUser(load<User | null>('user', null));
    setReady(true);
  }, []);
  useEffect(() => { if (ready) save('pins', pins); }, [pins, ready]);

  function login(e: React.FormEvent) {
    e.preventDefault();
    // NOTE: client-side gate only, kept from the standalone site. Real admin auth
    // must replace this before real PINs are loaded into the pool.
    if (pw === load('admin-pw', 'adith-admin')) { sessionStorage.setItem('adith-admin', '1'); setAuthed(true); }
    else setMsg('Wrong password.');
  }
  function parsePins(text: string): Pin[] {
    const out: Pin[] = [];
    for (const line of text.split('\n').map((s) => s.trim()).filter(Boolean)) {
      const m = line.match(/(\d{2,5})\D+([0-9*]{10,})/) || line.match(/([0-9*]{10,})/);
      if (!m) continue;
      out.push({ amount: m.length > 2 ? Number(m[1]) : 100, pin: m.length > 2 ? m[2] : m[1], used: false, addedAt: new Date().toISOString() });
    }
    return out;
  }
  function addFromText() {
    const parsed = parsePins(pinText);
    if (!parsed.length) { setMsg('No valid PINs found. One per line: amount PIN'); return; }
    setPins((p) => [...p, ...parsed]); setPinText(''); setMsg(parsed.length + ' card(s) uploaded to the pool.');
  }
  function addFromFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    f.text().then((t) => {
      const parsed = parsePins(t);
      if (!parsed.length) { setMsg('No valid PINs found in that file.'); return; }
      setPins((p) => [...p, ...parsed]); setMsg(parsed.length + ' card(s) uploaded from ' + f.name + '.');
    });
  }
  const left = pins.filter((p) => !p.used);
  const byAmount: Record<number, number> = {};
  left.forEach((p) => { byAmount[p.amount] = (byAmount[p.amount] || 0) + 1; });

  if (!authed) return (
    <main className="gv">
      <section className="gv-card" style={{ maxWidth: 460, margin: '60px auto' }}>
        <h2>Team admin</h2>
        <p className="mut">Enter the admin password to manage airtime cards and prizes.</p>
        <form onSubmit={login} className="gv-form" style={{ marginTop: 16 }}>
          <input type="password" placeholder="Admin password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn pri" type="submit">Open admin page</button>
        </form>
        {msg && <p className="gv-msg">{msg}</p>}
      </section>
    </main>
  );

  return (
    <main className="gv">
      <div className="gv-subnav">
        <span className="gv-kicker">Giveaway Admin</span>
        <Link className="btn gv-btn-small" href="/giveaway">← Waitlist &amp; Giveaway</Link>
      </div>
      {msg && <p className="gv-msg" role="status">{msg}</p>}
      <section className="gv-card">
        <h2>Airtime card pool</h2>
        <p className="mut">Cards available: <b>{left.length}</b>{Object.keys(byAmount).length > 0 && ' (' + Object.entries(byAmount).map(([a, n]) => '₦' + a + ' × ' + n).join(', ') + ')'}. Used: {pins.length - left.length}.</p>
        <div className="gv-form gv-form-wide" style={{ marginTop: 16 }}>
          <textarea rows={6} value={pinText} onChange={(e) => setPinText(e.target.value)} placeholder={'Paste cards, one per line:\n500 1234-5678-9012-3456\n1000 9876-5432-1098-7654'} />
          <button className="btn pri" onClick={addFromText}>Upload pasted cards</button>
          <label className="btn" style={{ textAlign: 'center', cursor: 'pointer' }}>
            Upload from file (.txt / .csv)
            <input type="file" accept=".txt,.csv" onChange={addFromFile} style={{ display: 'none' }} />
          </label>
        </div>
      </section>
      <section className="gv-card">
        <h2>Cards in pool</h2>
        {pins.length === 0 ? <p className="mut">No cards yet. Upload airtime cards above.</p> : (
          <div className="gv-tasks">{pins.map((p, i) => (
            <div className="gv-task" key={i}>
              <div><b>₦{p.amount}</b> · <code>{p.used ? '•••• used' : p.pin}</code>
                <span className="mut gv-small">{p.used ? 'Won by ' + (p.winner || 'unknown') : 'Available'}</span></div>
              {!p.used && <button className="btn gv-btn-small" onClick={() => setPins((ps) => ps.filter((_, j) => j !== i))}>Remove</button>}
            </div>))}</div>)}
      </section>
      <section className="gv-card">
        <h2>Waitlist &amp; wins</h2>
        <p className="mut">{user ? 'Latest waitlist join in this browser: ' + user.name + ' (' + user.email + ').' : 'No waitlist joins in this browser yet.'} The full waitlist is stored in the workspace Supabase project (giveaway_waitlist) — view it in the Supabase dashboard; it is not publicly readable.</p>
        {wins.length > 0 && <div className="gv-wins">{wins.map((w, i) => <p key={i}><b>{w.label}</b> <span className="mut gv-small-inline">{new Date(w.at).toLocaleString()}</span></p>)}</div>}
        <div className="gv-form gv-form-wide" style={{ marginTop: 18 }}>
          <input type="password" placeholder="New admin password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          <button className="btn" onClick={() => { if (newPw.length >= 6) { save('admin-pw', newPw); setNewPw(''); setMsg('Admin password changed.'); } else setMsg('Password must be at least 6 characters.'); }}>Change admin password</button>
        </div>
      </section>
    </main>
  );
}
