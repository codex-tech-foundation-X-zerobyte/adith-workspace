'use server';
import { createClient } from '@supabase/supabase-js';
import { dualWriteGiveawayEvent, dualWriteLeaderboardSnapshot } from '@/lib/mongo-giveaway';

export type JoinResult = { ok: boolean; already?: boolean; error?: string };

// Waitlist join: writes to public.giveaway_waitlist in the workspace Supabase project.
// Server-side only. Prefer the service-role key (bypasses RLS, immune to anon-key
// env mistakes); fall back to the anon key, which RLS allows to insert only.
// The project URL is public; pin it as fallback so a wrong env value cannot
// silently send joins to the wrong project.
const WORKSPACE_SUPABASE_URL = 'https://nnbpgkrfqxngpjqorjad.supabase.co';

function joinClient() {
  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const url = envUrl.includes('nnbpgkrfqxngpjqorjad') ? envUrl : WORKSPACE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function joinWaitlist(name: string, email: string, phone: string): Promise<JoinResult> {
  const n = name.trim(), e = email.trim().toLowerCase(), p = phone.trim();
  if (n.length < 2 || n.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 200 || p.length > 30) {
    return { ok: false, error: 'Enter your name and a valid email to join the waitlist.' };
  }
  try {
    const supabase = joinClient();
    const { error } = await supabase.from('giveaway_waitlist').insert({ name: n, email: e, phone: p || null });
    if (!error) { await dualWriteGiveawayEvent('join', e); return { ok: true }; }
    // Unique email: they are already on the list, which is a success for the visitor.
    if (error.code === '23505') return { ok: true, already: true };
    console.error('joinWaitlist insert failed', error.code, error.message);
    return { ok: false, error: 'Your seat could not be saved just now. Please try again in a moment.' };
  } catch (err) {
    console.error('joinWaitlist threw', err instanceof Error ? err.message : String(err));
    return { ok: false, error: 'Your seat could not be saved just now. Please try again in a moment.' };
  }
}

// ---- Games, leaderboard, proof tasks, admin (14 Dec 2026 upgrade) ----
// All prize dispensing is server-side via the service role; prize codes and
// proof images never reach the browser except a winner's own code.

const ADMIN_PW = () => process.env.GIVEAWAY_ADMIN_PASSWORD || 'adith-admin';
const isAdmin = (pw: string) => typeof pw === 'string' && pw.length > 0 && pw === ADMIN_PW();
const cleanEmail = (e: string) => (e || '').trim().toLowerCase();

// Delta sync: client sends change since last sync so server-settled balances
// (PvP escrow/payouts, verified task credits) are never overwritten.
export async function syncPoints(email: string, delta: number): Promise<{ ok: boolean; balance: number | null }> {
  const e = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || !Number.isFinite(delta)) return { ok: false, balance: null };
  try {
    const supabase = joinClient();
    const { data } = await supabase.from('giveaway_waitlist').select('points').eq('email', e).maybeSingle();
    if (!data) return { ok: false, balance: null };
    const next = Math.max(0, Math.min(100000, data.points + Math.floor(delta)));
    if (next !== data.points) await supabase.from('giveaway_waitlist').update({ points: next }).eq('email', e);
    await dualWriteLeaderboardSnapshot(e, next);
    return { ok: true, balance: next };
  } catch { return { ok: false, balance: null }; }
}

export type LeaderRow = { name: string; points: number };
export async function getLeaderboard(): Promise<LeaderRow[]> {
  try {
    const supabase = joinClient();
    const { data } = await supabase.from('giveaway_waitlist')
      .select('name,points').order('points', { ascending: false }).order('created_at').limit(50);
    return (data ?? []).map((r) => ({ name: r.name, points: r.points }));
  } catch { return []; }
}

export type DrawResult = { ok: boolean; won: boolean; label?: string; code?: string | null; taskCredited?: number; balance?: number | null; error?: string };
// Server decides the outcome: ~1 in 4 plays wins, matching 3 gift cards of 12
// and a mostly-empty spin wheel. Launch-day pool is never drawn before launch.
export async function drawPrize(email: string, game: 'cards' | 'spin'): Promise<DrawResult> {
  const e = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, won: false, error: 'Join the waitlist first to play.' };
  try {
    const supabase = joinClient();
    const { data: member } = await supabase.from('giveaway_waitlist').select('email').eq('email', e).maybeSingle();
    if (!member) return { ok: false, won: false, error: 'Join the waitlist first to play.' };
    await recordPlay(e, game, 'played');
    const credit = game === 'spin' ? await creditGameTask(e, 'daily-spin') : { credited: 0, balance: null };
    if (Math.random() >= 0.25) return { ok: true, won: false, taskCredited: credit.credited, balance: credit.balance };
    const { data: pool } = await supabase.from('giveaway_prizes')
      .select('id,label,code').eq('pool', 'regular').eq('used', false).limit(100);
    if (!pool || pool.length === 0) {
      // No prizes loaded yet: record the win as pending so the team rewards it.
      const label = '₦1,000 Airtime/Data/Cash prize';
      await supabase.from('giveaway_wins').insert({ email: e, prize: label, game, status: 'pending' });
      await dualWriteGiveawayEvent('win', e, { game, status: 'pending', pool: 'regular' });
      return { ok: true, won: true, label, code: null, taskCredited: credit.credited, balance: credit.balance };
    }
    const prize = pool[Math.floor(Math.random() * pool.length)];
    const { data: claimed } = await supabase.from('giveaway_prizes')
      .update({ used: true, winner_email: e }).eq('id', prize.id).eq('used', false).select('id').maybeSingle();
    if (!claimed) return { ok: true, won: false, taskCredited: credit.credited, balance: credit.balance };
    await supabase.from('giveaway_wins').insert({ email: e, prize: prize.label, game, status: 'pending', prize_id: prize.id });
    await dualWriteGiveawayEvent('win', e, { game, status: 'pending', pool: 'regular' });
    return { ok: true, won: true, label: prize.label, code: prize.code ?? null, taskCredited: credit.credited, balance: credit.balance };
  } catch (err) {
    console.error('drawPrize threw', err instanceof Error ? err.message : String(err));
    return { ok: false, won: false, error: 'The game could not reach the prize pool. Your points were not taken — try again.' };
  }
}

export async function submitProof(email: string, name: string, taskId: string, points: number, image: string)
  : Promise<{ ok: boolean; error?: string }> {
  const e = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, error: 'Join the waitlist first.' };
  if (!image.startsWith('data:image/') || image.length > 2_000_000)
    return { ok: false, error: 'Upload a screenshot image under about 1.5MB.' };
  try {
    const supabase = joinClient();
    const { error } = await supabase.from('giveaway_task_proofs').insert({
      email: e, name: (name || '').slice(0, 120), task_id: taskId.slice(0, 60),
      points: Math.max(0, Math.min(500, Math.floor(points) || 0)), image, status: 'pending',
    });
    if (error) return { ok: false, error: 'Proof could not be saved. Please try again.' };
    await dualWriteGiveawayEvent('proof_submitted', e, {
      task_id: taskId.slice(0, 60),
      points: Math.max(0, Math.min(500, Math.floor(points) || 0)),
      status: 'pending',
    });
    return { ok: true };
  } catch { return { ok: false, error: 'Proof could not be saved. Please try again.' }; }
}

export type AdminData = {
  ok: boolean;
  wins: { id: string; email: string; prize: string; game: string | null; status: string; created_at: string }[];
  proofs: { id: string; email: string; name: string | null; task_id: string; points: number; image: string; status: string; created_at: string }[];
  prizes: { id: string; kind: string; amount: number; label: string; pool: string; used: boolean; winner_email: string | null; created_at: string }[];
  waitlist: { id: string; name: string; email: string; phone: string | null; points: number; created_at: string }[];
  waitlistCount: number;
};
export async function getAdminData(pw: string): Promise<AdminData> {
  const empty: AdminData = { ok: false, wins: [], proofs: [], prizes: [], waitlist: [], waitlistCount: 0 };
  if (!isAdmin(pw)) return empty;
  try {
    const supabase = joinClient();
    const [wins, proofs, prizes, waitlist] = await Promise.all([
      supabase.from('giveaway_wins').select('id,email,prize,game,status,created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('giveaway_task_proofs').select('id,email,name,task_id,points,image,status,created_at').order('created_at', { ascending: false }).limit(100),
      supabase.from('giveaway_prizes').select('id,kind,amount,label,pool,used,winner_email,created_at').order('created_at', { ascending: false }).limit(500),
      supabase.from('giveaway_waitlist').select('id,name,email,phone,points,created_at').order('created_at', { ascending: false }).limit(1000),
    ]);
    return { ok: true, wins: wins.data ?? [], proofs: proofs.data ?? [], prizes: prizes.data ?? [], waitlist: waitlist.data ?? [], waitlistCount: (waitlist.data ?? []).length };
  } catch { return empty; }
}

export async function adminReviewProof(pw: string, id: string, approve: boolean): Promise<{ ok: boolean }> {
  if (!isAdmin(pw)) return { ok: false };
  try {
    const supabase = joinClient();
    const { data: proof } = await supabase.from('giveaway_task_proofs')
      .select('email,points,status').eq('id', id).maybeSingle();
    if (!proof || proof.status !== 'pending') return { ok: false };
    await supabase.from('giveaway_task_proofs')
      .update({ status: approve ? 'approved' : 'rejected', reviewed_at: new Date().toISOString() }).eq('id', id);
    if (approve && proof.points > 0) {
      const { data: member } = await supabase.from('giveaway_waitlist').select('points').eq('email', proof.email).maybeSingle();
      if (member) {
        await supabase.from('giveaway_waitlist').update({ points: member.points + proof.points }).eq('email', proof.email);
        await dualWriteLeaderboardSnapshot(proof.email, member.points + proof.points);
      }
    }
    return { ok: true };
  } catch { return { ok: false }; }
}

export async function adminMarkWinSent(pw: string, id: string): Promise<{ ok: boolean }> {
  if (!isAdmin(pw)) return { ok: false };
  try {
    const supabase = joinClient();
    const { error } = await supabase.from('giveaway_wins').update({ status: 'sent' }).eq('id', id);
    return { ok: !error };
  } catch { return { ok: false }; }
}

// Lines: kind amount code [pool]  e.g. "airtime 1000 1234-5678-9012-3456"
// "cash 1000" / "data 1000" / "discount 20 ZEROBYTE20 launch"
export async function adminAddPrizes(pw: string, text: string): Promise<{ ok: boolean; added: number }> {
  if (!isAdmin(pw)) return { ok: false, added: 0 };
  const rows: { kind: string; amount: number; label: string; code: string | null; pool: string }[] = [];
  for (const line of text.split('\n').map((s) => s.trim()).filter(Boolean)) {
    const parts = line.split(/\s+/);
    const kind = (parts[0] || '').toLowerCase();
    const amount = Number(parts[1]);
    if (!['airtime', 'data', 'cash', 'discount'].includes(kind) || !amount) continue;
    if (kind !== 'discount' && amount < 1000) continue; // Samuel: minimum ₦1,000
    const pool = parts.some((p) => p.toLowerCase() === 'launch') ? 'launch' : 'regular';
    const code = parts.slice(2).find((p) => p.toLowerCase() !== 'launch' && p.toLowerCase() !== 'regular') ?? null;
    const label = kind === 'discount' ? `${amount}% Zerøbyte Discount`
      : `₦${amount.toLocaleString()} ${kind === 'cash' ? 'Cash' : kind === 'data' ? 'Data' : 'Airtime'}`;
    rows.push({ kind, amount, label, code, pool });
  }
  if (!rows.length) return { ok: false, added: 0 };
  try {
    const supabase = joinClient();
    const { error } = await supabase.from('giveaway_prizes').insert(rows);
    return { ok: !error, added: error ? 0 : rows.length };
  } catch { return { ok: false, added: 0 }; }
}

// ---- Server-verified game tasks + PvP RPS (Samuel, 14 Dec 2026) ----
// Game tasks credit ONLY from a server-recorded play. No client claim button.

const GAME_TASKS: Record<string, { points: number; game: string; needWin: boolean }> = {
  'daily-spin': { points: 15, game: 'spin', needWin: false },
  'daily-rps': { points: 15, game: 'rps', needWin: true },
};

async function recordPlay(email: string, game: string, result: string) {
  try {
    const { error } = await joinClient().from('giveaway_game_plays').insert({ email, game, result });
    if (!error) await dualWriteGiveawayEvent('play', email, { game, result });
  } catch { /* non-fatal */ }
}

async function creditGameTask(email: string, taskId: string): Promise<{ credited: number; balance: number | null }> {
  const spec = GAME_TASKS[taskId];
  if (!spec) return { credited: 0, balance: null };
  const supabase = joinClient();
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  let q = supabase.from('giveaway_game_plays').select('id')
    .eq('email', email).eq('game', spec.game).gte('created_at', dayStart.toISOString()).limit(1);
  if (spec.needWin) q = q.eq('result', 'won');
  const { data: plays } = await q;
  if (!plays || plays.length === 0) return { credited: 0, balance: null };
  const { error } = await supabase.from('giveaway_task_credits')
    .insert({ email, task_id: taskId, points: spec.points });
  if (error) return { credited: 0, balance: null }; // already credited today (unique)
  const { data: member } = await supabase.from('giveaway_waitlist').select('points').eq('email', email).maybeSingle();
  if (!member) return { credited: 0, balance: null };
  const balance = member.points + spec.points;
  await supabase.from('giveaway_waitlist').update({ points: balance }).eq('email', email);
  await dualWriteLeaderboardSnapshot(email, balance);
  return { credited: spec.points, balance };
}

// Called by the client after a game completes; server verifies the play exists.
export async function claimGameTask(email: string, taskId: string)
  : Promise<{ ok: boolean; credited: number; balance: number | null; error?: string }> {
  const e = cleanEmail(email);
  if (!GAME_TASKS[taskId]) return { ok: false, credited: 0, balance: null, error: 'Unknown task.' };
  try {
    const r = await creditGameTask(e, taskId);
    if (r.credited === 0) return { ok: false, credited: 0, balance: null, error: 'Play the game first — points credit automatically after a real play.' };
    return { ok: true, credited: r.credited, balance: r.balance };
  } catch { return { ok: false, credited: 0, balance: null, error: 'Could not verify your play. Try again.' }; }
}

// RPS vs computer, outcome + bet settled server-side against waitlist points.
export async function playRpsCpu(email: string, choice: string, bet: number)
  : Promise<{ ok: boolean; cpu?: string; result?: string; balance?: number; taskCredited?: number; error?: string }> {
  const e = cleanEmail(email);
  const stake = Math.max(10, Math.min(10000, Math.floor(bet) || 0));
  if (!['rock', 'paper', 'scissors'].includes(choice)) return { ok: false, error: 'Pick rock, paper or scissors.' };
  try {
    const supabase = joinClient();
    const { data: member } = await supabase.from('giveaway_waitlist').select('points').eq('email', e).maybeSingle();
    if (!member) return { ok: false, error: 'Join the waitlist first to play.' };
    if (member.points < stake) return { ok: false, error: `You need ${stake} points for that bet.` };
    const options = ['rock', 'paper', 'scissors'];
    const cpu = options[Math.floor(Math.random() * 3)];
    const beats: Record<string, string> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    const result = choice === cpu ? 'draw' : beats[choice] === cpu ? 'won' : 'lost';
    const balance = member.points + (result === 'won' ? stake : result === 'lost' ? -stake : 0);
    await supabase.from('giveaway_waitlist').update({ points: balance }).eq('email', e);
    await dualWriteLeaderboardSnapshot(e, balance);
    await recordPlay(e, 'rps', result);
    let taskCredited = 0; let finalBalance = balance;
    if (result === 'won') {
      const c = await creditGameTask(e, 'daily-rps');
      taskCredited = c.credited; if (c.balance !== null) finalBalance = c.balance;
    }
    return { ok: true, cpu, result, balance: finalBalance, taskCredited };
  } catch { return { ok: false, error: 'The game could not be settled. Try again.' }; }
}

// ---- Presence + PvP ----
export type OnlinePlayer = { email: string; name: string; points: number };
export type RpsMatch = {
  id: string; challenger_email: string; challenger_name: string; opponent_email: string;
  opponent_name: string; bet: number; status: string; winner_email: string | null;
  challenger_choice: string | null; opponent_choice: string | null; expires_at: string; created_at: string;
};

async function expireMatches(supabase: ReturnType<typeof joinClient>) {
  const { data: stale } = await supabase.from('giveaway_rps_matches')
    .select('id,challenger_email,opponent_email,bet,escrowed,status')
    .in('status', ['invited', 'accepted']).lt('expires_at', new Date().toISOString()).limit(50);
  for (const m of stale ?? []) {
    await supabase.from('giveaway_rps_matches').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', m.id);
    if (m.escrowed) {
      for (const em of [m.challenger_email, m.opponent_email]) {
        const { data: mem } = await supabase.from('giveaway_waitlist').select('points').eq('email', em).maybeSingle();
        if (mem) {
          await supabase.from('giveaway_waitlist').update({ points: mem.points + m.bet }).eq('email', em);
          await dualWriteLeaderboardSnapshot(em, mem.points + m.bet);
        }
      }
    }
  }
}

export async function heartbeat(email: string, name: string): Promise<{ ok: boolean }> {
  const e = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false };
  try {
    await joinClient().from('giveaway_presence')
      .upsert({ email: e, name: (name || 'Player').slice(0, 120), last_seen: new Date().toISOString() });
    return { ok: true };
  } catch { return { ok: false }; }
}

export async function getOnlinePlayers(exceptEmail: string): Promise<OnlinePlayer[]> {
  try {
    const supabase = joinClient();
    const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data } = await supabase.from('giveaway_presence')
      .select('email,name').gte('last_seen', since).neq('email', cleanEmail(exceptEmail)).limit(50);
    if (!data?.length) return [];
    const { data: members } = await supabase.from('giveaway_waitlist')
      .select('email,points').in('email', data.map((d) => d.email));
    const pts = new Map((members ?? []).map((m) => [m.email, m.points]));
    return data.map((d) => ({ email: d.email, name: d.name, points: pts.get(d.email) ?? 0 }));
  } catch { return []; }
}

export async function getMyMatches(email: string): Promise<RpsMatch[]> {
  const e = cleanEmail(email);
  try {
    const supabase = joinClient();
    await expireMatches(supabase);
    const { data } = await supabase.from('giveaway_rps_matches')
      .select('id,challenger_email,challenger_name,opponent_email,opponent_name,bet,status,winner_email,challenger_choice,opponent_choice,expires_at,created_at')
      .or(`challenger_email.eq.${e},opponent_email.eq.${e}`)
      .order('created_at', { ascending: false }).limit(10);
    // Hide the other player's choice until both are in (or match completed).
    return (data ?? []).map((m) => {
      if (m.status === 'completed') return m;
      const both = m.challenger_choice && m.opponent_choice;
      if (both) return m;
      return {
        ...m,
        challenger_choice: m.challenger_email === e ? m.challenger_choice : null,
        opponent_choice: m.opponent_email === e ? m.opponent_choice : null,
      };
    });
  } catch { return []; }
}

export async function inviteRps(email: string, name: string, opponentEmail: string, bet: number)
  : Promise<{ ok: boolean; error?: string }> {
  const e = cleanEmail(email), opp = cleanEmail(opponentEmail);
  const stake = Math.max(10, Math.min(10000, Math.floor(bet) || 0));
  if (e === opp) return { ok: false, error: 'You cannot invite yourself.' };
  try {
    const supabase = joinClient();
    await expireMatches(supabase);
    const [{ data: me }, { data: them }] = await Promise.all([
      supabase.from('giveaway_waitlist').select('points').eq('email', e).maybeSingle(),
      supabase.from('giveaway_waitlist').select('name,points').eq('email', opp).maybeSingle(),
    ]);
    if (!me || !them) return { ok: false, error: 'Both players must be on the waitlist.' };
    if (me.points < stake) return { ok: false, error: `You need ${stake} points to invite with that bet.` };
    const { data: open } = await supabase.from('giveaway_rps_matches').select('id')
      .eq('challenger_email', e).eq('opponent_email', opp).in('status', ['invited', 'accepted']).limit(1);
    if (open?.length) return { ok: false, error: 'You already have an open match with this player.' };
    const { error } = await supabase.from('giveaway_rps_matches').insert({
      challenger_email: e, challenger_name: (name || 'Player').slice(0, 120),
      opponent_email: opp, opponent_name: them.name, bet: stake,
    });
    return error ? { ok: false, error: 'Invite could not be sent. Try again.' } : { ok: true };
  } catch { return { ok: false, error: 'Invite could not be sent. Try again.' }; }
}

export async function respondRps(email: string, matchId: string, accept: boolean)
  : Promise<{ ok: boolean; balance?: number; error?: string }> {
  const e = cleanEmail(email);
  try {
    const supabase = joinClient();
    await expireMatches(supabase);
    const { data: m } = await supabase.from('giveaway_rps_matches').select('*').eq('id', matchId).maybeSingle();
    if (!m || m.opponent_email !== e || m.status !== 'invited') return { ok: false, error: 'This invite is no longer open.' };
    if (!accept) {
      await supabase.from('giveaway_rps_matches').update({ status: 'declined', updated_at: new Date().toISOString() }).eq('id', matchId);
      return { ok: true };
    }
    const [{ data: me }, { data: them }] = await Promise.all([
      supabase.from('giveaway_waitlist').select('points').eq('email', e).maybeSingle(),
      supabase.from('giveaway_waitlist').select('points').eq('email', m.challenger_email).maybeSingle(),
    ]);
    if (!me || !them) return { ok: false, error: 'Player not found.' };
    if (me.points < m.bet) return { ok: false, error: `You need ${m.bet} points to accept this bet.` };
    if (them.points < m.bet) return { ok: false, error: 'The challenger no longer has enough points.' };
    // Escrow both bets.
    await supabase.from('giveaway_waitlist').update({ points: me.points - m.bet }).eq('email', e);
    await supabase.from('giveaway_waitlist').update({ points: them.points - m.bet }).eq('email', m.challenger_email);
    await dualWriteLeaderboardSnapshot(e, me.points - m.bet);
    await dualWriteLeaderboardSnapshot(m.challenger_email, them.points - m.bet);
    await supabase.from('giveaway_rps_matches')
      .update({ status: 'accepted', escrowed: true, expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(), updated_at: new Date().toISOString() })
      .eq('id', matchId);
    return { ok: true, balance: me.points - m.bet };
  } catch { return { ok: false, error: 'Could not respond to the invite. Try again.' }; }
}

export async function playRpsPvp(email: string, matchId: string, choice: string)
  : Promise<{ ok: boolean; status?: string; winner?: string | null; balance?: number; error?: string }> {
  const e = cleanEmail(email);
  if (!['rock', 'paper', 'scissors'].includes(choice)) return { ok: false, error: 'Pick rock, paper or scissors.' };
  try {
    const supabase = joinClient();
    await expireMatches(supabase);
    const { data: m } = await supabase.from('giveaway_rps_matches').select('*').eq('id', matchId).maybeSingle();
    if (!m || m.status !== 'accepted' || (m.challenger_email !== e && m.opponent_email !== e))
      return { ok: false, error: 'This match is not in play.' };
    const isChallenger = m.challenger_email === e;
    if ((isChallenger && m.challenger_choice) || (!isChallenger && m.opponent_choice))
      return { ok: false, error: 'You already picked. Waiting for your opponent.' };
    const patch = isChallenger ? { challenger_choice: choice } : { opponent_choice: choice };
    const { data: updated } = await supabase.from('giveaway_rps_matches')
      .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', matchId).select('*').maybeSingle();
    if (!updated?.challenger_choice || !updated?.opponent_choice) return { ok: true, status: 'waiting' };
    const beats: Record<string, string> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    const c = updated.challenger_choice, o = updated.opponent_choice;
    const winner = c === o ? null : beats[c] === o ? updated.challenger_email : updated.opponent_email;
    await supabase.from('giveaway_rps_matches')
      .update({ status: 'completed', winner_email: winner, updated_at: new Date().toISOString() }).eq('id', matchId);
    // Settle escrow: winner takes both bets, draw refunds each.
    for (const em of [updated.challenger_email, updated.opponent_email]) {
      const { data: mem } = await supabase.from('giveaway_waitlist').select('points').eq('email', em).maybeSingle();
      if (!mem) continue;
      const payout = winner === null ? updated.bet : winner === em ? updated.bet * 2 : 0;
      if (payout) {
        await supabase.from('giveaway_waitlist').update({ points: mem.points + payout }).eq('email', em);
        await dualWriteLeaderboardSnapshot(em, mem.points + payout);
      }
      if (em === e) var myBalance = mem.points + payout;
    }
    await recordPlay(updated.challenger_email, 'rps-pvp', winner === null ? 'draw' : winner === updated.challenger_email ? 'won' : 'lost');
    await recordPlay(updated.opponent_email, 'rps-pvp', winner === null ? 'draw' : winner === updated.opponent_email ? 'won' : 'lost');
    return { ok: true, status: 'completed', winner, balance: myBalance };
  } catch { return { ok: false, error: 'Your pick could not be saved. Try again.' }; }
}

export async function getBalance(email: string): Promise<{ ok: boolean; balance: number | null }> {
  try {
    const { data } = await joinClient().from('giveaway_waitlist')
      .select('points').eq('email', cleanEmail(email)).maybeSingle();
    return { ok: !!data, balance: data?.points ?? null };
  } catch { return { ok: false, balance: null }; }
}
