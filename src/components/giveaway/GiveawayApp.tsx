'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import { joinWaitlist, syncPoints, getLeaderboard, drawPrize, submitProof, getAdminData, adminReviewProof, adminMarkWinSent, adminAddPrizes, type LeaderRow, type AdminData } from '@/app/(site)/giveaway/actions';
import { signInWithAdith as startAdithSignIn, loadAdithSession, clearAdithSession, type AdithSession } from '@/lib/adith-id';

// ADITH launch waitlist + giveaway, merged into the workspace site.
// Waitlist joins are saved server-side (giveaway_waitlist); points, tasks and the
// card game are client-side for now. Launch: Sunday 10 January 2027, live online.

const LAUNCH = new Date('2027-01-10T12:00:00+01:00').getTime();
const PICK_COST = 50;

const TASKS = [
  { id: 'waitlist', label: 'Join the launch waitlist', points: 100, hint: 'Automatic when you sign up on the Join page' },
  { id: 'ig', label: 'Follow @sephrytech on Instagram', points: 50, url: 'https://instagram.com/sephrytech', cta: 'Open Instagram', proof: true },
  { id: 'tiktok', label: 'Follow @sephrytech on TikTok', points: 50, url: 'https://www.tiktok.com/@sephrytech', cta: 'Open TikTok', proof: true },
  { id: 'whatsapp', label: 'Join the WhatsApp Channel', points: 50, url: 'https://whatsapp.com/channel/0029Vb7uHKPLo4hdqdtZL72f', cta: 'Open WhatsApp', proof: true },
  { id: 'x', label: 'Follow @sephrytech on X', points: 30, url: 'https://x.com/sephrytech', cta: 'Open X', proof: true },
  { id: 'share', label: 'Share the launch flyer with 2 friends', points: 70, proof: true },
  { id: 'daily', label: 'Daily check-in', points: 20, daily: true },
  { id: 'daily-spin', label: 'Daily spin bonus — play Spin once today', points: 15, daily: true, hint: 'Claim after your first spin of the day' },
  { id: 'daily-share', label: 'Daily share — post the giveaway link on your status/story', points: 25, daily: true, proof: true },
  { id: 'daily-rps', label: 'Daily challenge — win one Rock Paper Scissors round', points: 15, daily: true, hint: 'Claim after a win in the games hub' },
] as const;

const SPIN_COST = 50;
const WHEEL = ['Try again later','₦1,000+ Prize','Try again later','Try again later','Zerøbyte Discount','Try again later','Try again later','₦1,000+ Prize','Try again later','Try again later','Try again later','Try again later'] as const;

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
export type GiveawayView = 'home' | 'join' | 'tasks' | 'play' | 'winners' | 'leaderboard';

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
  ['play', 'Games', '/giveaway/play'], ['leaderboard', 'Leaderboard', '/giveaway/leaderboard'], ['winners', 'Winners', '/giveaway/winners'],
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
  const [picked, setPicked] = useState<number | null>(null);
  const [pickResult, setPickResult] = useState<string>('');
  const [game, setGame] = useState<'cards' | 'spin' | 'rps'>('cards');
  const [spinDeg, setSpinDeg] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState('');
  const [bet, setBet] = useState(50);
  const [rps, setRps] = useState<{ you: string; cpu: string; text: string } | null>(null);
  const [leaders, setLeaders] = useState<LeaderRow[] | null>(null);
  const [proofSent, setProofSent] = useState<Record<string, boolean>>({});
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
  useEffect(() => { if (ready && user) { const t = setTimeout(() => { void syncPoints(user.email, points); }, 800); return () => clearTimeout(t); } }, [points, ready, user]);
  useEffect(() => { if (view === 'leaderboard') { getLeaderboard().then(setLeaders).catch(() => setLeaders([])); } }, [view]);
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
    if ('proof' in t && t.proof) { setMsg('This task needs proof: open the profile, follow, then upload a screenshot. Verification within 12 hours — points are awarded after approval.'); return; }
    const today = new Date().toISOString().slice(0, 10);
    const key = 'daily' in t && t.daily ? `${t.id}:${today}` : t.id;
    if (done[key]) { setMsg('Already claimed. Come back tomorrow for daily tasks.'); return; }
    if ('url' in t && t.url) window.open(t.url, '_blank', 'noopener');
    setDone((d) => ({ ...d, [key]: true })); setPoints((p) => p + t.points);
    setMsg(`+${t.points} points — ${t.label}.`);
  }

  async function uploadProof(t: (typeof TASKS)[number], file: File | undefined) {
    if (!user || !file) return;
    if (!file.type.startsWith('image/')) { setMsg('Upload a screenshot image as proof.'); return; }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = reject; img.src = url;
    }).catch(() => '');
    if (!dataUrl) { setMsg('That image could not be read. Try another screenshot.'); return; }
    const res = await submitProof(user.email, user.name, t.id, t.points, dataUrl);
    if (res.ok) {
      setProofSent((s) => ({ ...s, [t.id]: true }));
      setMsg('Proof received. Verification within 12 hours — points are awarded after approval.');
    } else setMsg(res.error ?? 'Proof could not be saved. Please try again.');
  }

  async function pickCard(i: number) {
    if (!user) { setMsg('Join the waitlist first to play.'); return; }
    if (picked !== null || busy) return;
    if (points < PICK_COST) { setMsg(`You need ${PICK_COST} points to pick a card. Complete tasks to earn more.`); return; }
    setBusy(true);
    const res = await drawPrize(user.email, 'cards');
    setBusy(false);
    if (!res.ok) { setMsg(res.error ?? 'Please try again.'); return; }
    setPoints((p) => p - PICK_COST); setPicked(i);
    if (res.won && res.label) {
      setPickResult(res.label);
      setWins((w) => [{ label: res.label as string, code: res.code ?? null, at: new Date().toISOString() }, ...w]);
      setMsg(res.code
        ? `You found a gift card: ${res.label}! Your code is on the Winners page — it is yours alone.`
        : `You found a gift card: ${res.label}! The team will send your prize to ${user.email} — track it on the Winners page.`);
    } else {
      setPickResult('Try again later');
      setMsg('Try again later — only 3 of the 12 cards carry gifts. Earn more points and pick again.');
    }
  }

  async function spinWheel() {
    if (!user) { setMsg('Join the waitlist first to play.'); return; }
    if (spinning) return;
    if (points < SPIN_COST) { setMsg(`You need ${SPIN_COST} points to spin. Complete tasks to earn more.`); return; }
    setSpinning(true); setSpinResult('');
    const res = await drawPrize(user.email, 'spin');
    if (!res.ok) { setSpinning(false); setMsg(res.error ?? 'Please try again.'); return; }
    setPoints((p) => p - SPIN_COST);
    const winIdx = [1, 4, 7];
    const loseIdx = WHEEL.map((_, i) => i).filter((i) => !winIdx.includes(i));
    const target = res.won ? winIdx[Math.floor(Math.random() * winIdx.length)] : loseIdx[Math.floor(Math.random() * loseIdx.length)];
    const seg = 360 / WHEEL.length;
    setSpinDeg((d) => d + 360 * 5 + ((360 - target * seg - seg / 2 - (d % 360) + 360) % 360));
    setTimeout(() => {
      setSpinning(false);
      if (res.won && res.label) {
        setSpinResult(res.label);
        setWins((w) => [{ label: res.label as string, code: res.code ?? null, at: new Date().toISOString() }, ...w]);
        setMsg(`The wheel landed on a gift: ${res.label}! The team will send your prize to ${user.email}.`);
      } else { setSpinResult('Try again later'); setMsg('Try again later — the wheel is mostly empty. Bigger prizes drop on launch day, 10 January.'); }
    }, 3200);
  }

  function playRps(choice: 'rock' | 'paper' | 'scissors') {
    if (!user) { setMsg('Join the waitlist first to play.'); return; }
    const stake = Math.max(10, Math.floor(bet) || 0);
    if (points < stake) { setMsg(`You need ${stake} points for that bet. Lower the bet or complete tasks.`); return; }
    const options = ['rock', 'paper', 'scissors'] as const;
    const cpu = options[Math.floor(Math.random() * 3)];
    const beats: Record<string, string> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    if (choice === cpu) { setRps({ you: choice, cpu, text: `Draw — your ${stake} points are refunded.` }); return; }
    if (beats[choice] === cpu) {
      setPoints((p) => p + stake);
      setRps({ you: choice, cpu, text: `You win! +${stake} points (bet doubled).` });
    } else {
      setPoints((p) => p - stake);
      setRps({ you: choice, cpu, text: `Computer wins — you lose your ${stake} point bet.` });
    }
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
      <p className="gv-sub">Follow tasks need a screenshot proof — verification within 12 hours, points awarded after approval. Daily tasks reset every day.</p></div>
    {msgBox}
    <section className="gv-card"><div className="gv-tasks">
      {TASKS.map((t) => {
        const today = new Date().toISOString().slice(0, 10);
        const isDone = done['daily' in t && t.daily ? `${t.id}:${today}` : t.id];
        return (<div className="gv-task" key={t.id}>
          <div><b>{t.label}</b>
            {'url' in t && t.url && <span className="gv-small"><a href={t.url} target="_blank" rel="noreferrer">{t.cta} ↗</a></span>}
            {'hint' in t && t.hint && <span className="mut gv-small">{t.hint}</span>}</div>
          {'proof' in t && t.proof ? (
            <label className="btn gv-btn-small" style={{ cursor: 'pointer' }}>
              {proofSent[t.id] ? 'Proof sent — verifying' : `Upload proof · +${t.points} pts`}
              <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void uploadProof(t, e.target.files?.[0])} />
            </label>
          ) : (
            <button className="btn gv-btn-small" disabled={!!isDone} onClick={() => claimTask(t)}>{isDone ? 'Done' : `+${t.points} pts`}</button>
          )}
        </div>);
      })}
    </div>
    <div className="gv-cta"><Link className="btn pri" href="/giveaway/play">Play the card game →</Link></div></section>
  </>);
  else if (view === 'play') body = (<>
    <div className="gv-head"><p className="gv-kicker">Games Hub</p><h1>Play, win, <span className="gv-grad">climb the board</span></h1>
      <p className="gv-sub">Gifts are rare on purpose: airtime, data and cash from ₦1,000, plus Zerøbyte discounts. The biggest prizes drop live on launch day, 10 January 2027.</p></div>
    {msgBox}
    <div className="gv-tabs" role="tablist" aria-label="Games">
      {([['cards', 'Pick a Card'], ['spin', 'Spin Wheel'], ['rps', 'Rock Paper Scissors']] as const).map(([g, l]) => (
        <button key={g} role="tab" aria-selected={game === g} className={game === g ? 'on' : ''} onClick={() => setGame(g)}>{l}</button>))}
    </div>
    {game === 'cards' && (<section className="gv-card">
      <h2>Pick a Card — {PICK_COST} points</h2>
      <p className="mut">12 cards, only 3 carry gifts. The other 9 say Try again later. Gift positions shuffle every round.</p>
      <div className="gv-deck">
        {Array.from({ length: 12 }, (_, i) => (
          <button key={i} className={`gv-pcard ${picked === i ? (pickResult === 'Try again later' ? 'lost' : 'won') : ''} ${picked !== null && picked !== i ? 'dim' : ''}`}
            onClick={() => void pickCard(i)} disabled={picked !== null || busy} aria-label={`Card ${i + 1}`}>
            {picked === i ? <span>{pickResult}</span> : <span className="gv-back"><Logo size={30} /></span>}
          </button>))}
      </div>
      <div className="gv-cta">
        {picked !== null && <button className="btn pri" onClick={() => { setPicked(null); setPickResult(''); setMsg('New round — gift cards hidden again. Pick wisely!'); }}>Play again — reshuffle</button>}
        <Link className="btn" href="/giveaway/tasks">Earn more points</Link>
        <Link className="btn" href="/giveaway/leaderboard">Leaderboard</Link>
      </div>
    </section>)}
    {game === 'spin' && (<section className="gv-card" style={{ textAlign: 'center' }}>
      <h2>Spin Wheel — {SPIN_COST} points</h2>
      <p className="mut">Most segments say Try again later. Land a gift segment to win ₦1,000+ airtime, data or cash, or a Zerøbyte discount.</p>
      <div className="gv-wheel-wrap">
        <div className="gv-wheel-pointer" />
        <div className="gv-wheel" style={{ transform: `rotate(${spinDeg}deg)` }}>
          {WHEEL.map((s, i) => <span key={i} className="gv-wheel-seg" style={{ transform: `rotate(${i * 30 + 15}deg)` }}>{s}</span>)}
        </div>
      </div>
      {spinResult && <p className="gv-msg">{spinResult}</p>}
      <div className="gv-cta">
        <button className="btn pri" onClick={() => void spinWheel()} disabled={spinning}>{spinning ? 'Spinning…' : `Spin · ${SPIN_COST} pts`}</button>
        <Link className="btn" href="/giveaway/tasks">Earn more points</Link>
      </div>
    </section>)}
    {game === 'rps' && (<section className="gv-card" style={{ textAlign: 'center' }}>
      <h2>Rock Paper Scissors</h2>
      <p className="mut">Bet your points against the computer. Win and your bet doubles, draw refunds it, lose and it is gone. Player-vs-player battles come later.</p>
      <div className="gv-form" style={{ marginTop: 18 }}>
        <label className="mut" style={{ textAlign: 'left' }}>Your bet (points)
          <input type="number" min={10} step={10} value={bet} onChange={(e) => setBet(Number(e.target.value))} style={{ marginTop: 6 }} /></label>
      </div>
      <div className="gv-cta">
        {(['rock', 'paper', 'scissors'] as const).map((c) => (
          <button key={c} className="btn pri" onClick={() => playRps(c)}>{c[0].toUpperCase() + c.slice(1)}</button>))}
      </div>
      {rps && <p className="gv-msg">You played <b>{rps.you}</b> · Computer played <b>{rps.cpu}</b><br />{rps.text}</p>}
    </section>)}
  </>);
  else if (view === 'leaderboard') body = (<>
    <div className="gv-head"><p className="gv-kicker">Leaderboard</p><h1>Highest <span className="gv-grad">points</span></h1>
      <p className="gv-sub">Ranked by points from tasks and games. Top players get first shot at launch-day prizes on 10 January.</p></div>
    {msgBox}
    <section className="gv-card">
      {leaders === null ? <p className="mut" style={{ textAlign: 'center' }}>Loading leaderboard…</p>
        : leaders.length === 0 ? <p className="mut" style={{ textAlign: 'center' }}>No players yet — join the waitlist and be first on the board.</p>
        : <ol className="gv-board">{leaders.map((r, i) => (
          <li key={i} className={user && r.name === user.name ? 'me' : ''}>
            <span className="gv-rank">{i + 1}</span><span className="gv-board-name">{r.name}</span><b>{r.points} pts</b>
          </li>))}</ol>}
      <div className="gv-cta"><Link className="btn pri" href="/giveaway/tasks">Earn points</Link><Link className="btn" href="/giveaway/play">Play games</Link></div>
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
      <p className="gv-sub">ADITH declares itself open live online on <b>Sunday 10 January 2027</b>. Join the waitlist, complete tasks, earn points and play the games to win airtime, data and cash from ₦1,000. Founders, guest speakers and you — live.</p>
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
      <div className="gv-step"><div className="gv-n">03</div><h3>Pick a card</h3><p className="mut">Cards, spin wheel and Rock Paper Scissors. Gifts from ₦1,000 hide behind them — rare on purpose.</p></div>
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
  const [server, setServer] = useState<AdminData | null>(null);
  const [prizeText, setPrizeText] = useState('');
  const adminPw = () => sessionStorage.getItem('adith-admin-pw') || '';

  useEffect(() => {
    setAuthed(sessionStorage.getItem('adith-admin') === '1');
    if (sessionStorage.getItem('adith-admin') === '1') {
      getAdminData(sessionStorage.getItem('adith-admin-pw') || '').then(setServer).catch(() => setServer(null));
    }
    setPins(load('pins', [])); setWins(load('wins', [])); setUser(load<User | null>('user', null));
    setReady(true);
  }, []);
  useEffect(() => { if (ready) save('pins', pins); }, [pins, ready]);

  function login(e: React.FormEvent) {
    e.preventDefault();
    // NOTE: client-side gate only, kept from the standalone site. Real admin auth
    // must replace this before real PINs are loaded into the pool.
    if (pw === load('admin-pw', 'adith-admin')) {
      sessionStorage.setItem('adith-admin', '1'); sessionStorage.setItem('adith-admin-pw', pw); setAuthed(true);
      getAdminData(pw).then(setServer).catch(() => setServer(null));
    } else setMsg('Wrong password.');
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
        <h2>Winners to reward</h2>
        {!server ? <p className="mut">Loading server records… (needs the games migration applied)</p>
          : server.wins.length === 0 ? <p className="mut">No winners yet. Waitlist members: {server.waitlistCount}.</p>
          : <div className="gv-tasks">{server.wins.map((w) => (
            <div className="gv-task" key={w.id}>
              <div><b>{w.prize}</b><span className="mut gv-small">{w.email} · {w.game || 'game'} · {new Date(w.created_at).toLocaleString()} · status: {w.status}</span></div>
              {w.status !== 'sent' && <button className="btn gv-btn-small" onClick={async () => { const r = await adminMarkWinSent(adminPw(), w.id); if (r.ok) { setMsg('Marked as sent.'); setServer(await getAdminData(adminPw())); } }}>Mark sent</button>}
            </div>))}</div>}
      </section>
      <section className="gv-card">
        <h2>Task proof verification</h2>
        {!server ? <p className="mut">Loading…</p>
          : server.proofs.filter((p) => p.status === 'pending').length === 0 ? <p className="mut">No proofs waiting. Verification target: within 12 hours.</p>
          : <div className="gv-tasks">{server.proofs.filter((p) => p.status === 'pending').map((p) => (
            <div className="gv-task" key={p.id}>
              <div><b>{p.task_id}</b> · +{p.points} pts<span className="mut gv-small">{p.name || ''} {p.email} · {new Date(p.created_at).toLocaleString()}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.image} alt="Task proof screenshot" style={{ maxWidth: 260, borderRadius: 10, marginTop: 8, display: 'block' }} /></div>
              <div style={{ display: 'grid', gap: 8 }}>
                <button className="btn gv-btn-small" onClick={async () => { const r = await adminReviewProof(adminPw(), p.id, true); if (r.ok) { setMsg('Proof approved, points credited.'); setServer(await getAdminData(adminPw())); } }}>Approve</button>
                <button className="btn gv-btn-small" onClick={async () => { const r = await adminReviewProof(adminPw(), p.id, false); if (r.ok) { setMsg('Proof rejected.'); setServer(await getAdminData(adminPw())); } }}>Reject</button>
              </div>
            </div>))}</div>}
      </section>
      <section className="gv-card">
        <h2>Prize pool (server)</h2>
        <p className="mut">Airtime, data and cash minimum ₦1,000. Add <b>launch</b> at the end of a line for launch-day-only prizes. One per line: kind amount code [launch].</p>
        {server && <p className="mut" style={{ marginTop: 8 }}>In pool: {server.prizes.filter((p) => !p.used && p.pool === 'regular').length} regular · {server.prizes.filter((p) => !p.used && p.pool === 'launch').length} launch-day · {server.prizes.filter((p) => p.used).length} won.</p>}
        <div className="gv-form gv-form-wide" style={{ marginTop: 14 }}>
          <textarea rows={5} value={prizeText} onChange={(e) => setPrizeText(e.target.value)} placeholder={'airtime 1000 1234-5678-9012-3456\ndata 1000\ncash 5000 launch\ndiscount 20 ZEROBYTE20'} />
          <button className="btn pri" onClick={async () => { const r = await adminAddPrizes(adminPw(), prizeText); setMsg(r.ok ? r.added + ' prize(s) added to the pool.' : 'No valid prizes found. Check the format — minimum ₦1,000.'); if (r.ok) { setPrizeText(''); setServer(await getAdminData(adminPw())); } }}>Add prizes to pool</button>
        </div>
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
