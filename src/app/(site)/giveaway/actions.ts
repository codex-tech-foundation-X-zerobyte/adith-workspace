'use server';
import { createClient } from '@supabase/supabase-js';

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
    if (!error) return { ok: true };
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

export async function syncPoints(email: string, points: number): Promise<{ ok: boolean }> {
  const e = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || !Number.isFinite(points)) return { ok: false };
  try {
    const supabase = joinClient();
    const { data } = await supabase.from('giveaway_waitlist').select('points').eq('email', e).maybeSingle();
    if (!data) return { ok: false };
    const next = Math.max(0, Math.min(100000, Math.floor(points)));
    if (next !== data.points) await supabase.from('giveaway_waitlist').update({ points: next }).eq('email', e);
    return { ok: true };
  } catch { return { ok: false }; }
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

export type DrawResult = { ok: boolean; won: boolean; label?: string; code?: string | null; error?: string };
// Server decides the outcome: ~1 in 4 plays wins, matching 3 gift cards of 12
// and a mostly-empty spin wheel. Launch-day pool is never drawn before launch.
export async function drawPrize(email: string, game: 'cards' | 'spin'): Promise<DrawResult> {
  const e = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, won: false, error: 'Join the waitlist first to play.' };
  try {
    const supabase = joinClient();
    const { data: member } = await supabase.from('giveaway_waitlist').select('email').eq('email', e).maybeSingle();
    if (!member) return { ok: false, won: false, error: 'Join the waitlist first to play.' };
    if (Math.random() >= 0.25) return { ok: true, won: false };
    const { data: pool } = await supabase.from('giveaway_prizes')
      .select('id,label,code').eq('pool', 'regular').eq('used', false).limit(100);
    if (!pool || pool.length === 0) {
      // No prizes loaded yet: record the win as pending so the team rewards it.
      const label = '₦1,000 Airtime/Data/Cash prize';
      await supabase.from('giveaway_wins').insert({ email: e, prize: label, game, status: 'pending' });
      return { ok: true, won: true, label, code: null };
    }
    const prize = pool[Math.floor(Math.random() * pool.length)];
    const { data: claimed } = await supabase.from('giveaway_prizes')
      .update({ used: true, winner_email: e }).eq('id', prize.id).eq('used', false).select('id').maybeSingle();
    if (!claimed) return { ok: true, won: false };
    await supabase.from('giveaway_wins').insert({ email: e, prize: prize.label, game, status: 'pending', prize_id: prize.id });
    return { ok: true, won: true, label: prize.label, code: prize.code ?? null };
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
      if (member) await supabase.from('giveaway_waitlist').update({ points: member.points + proof.points }).eq('email', proof.email);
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
