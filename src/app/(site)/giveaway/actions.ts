'use server';
import { createClient } from '@/lib/supabase/server';

export type JoinResult = { ok: boolean; already?: boolean; error?: string };

// Waitlist join: writes to public.giveaway_waitlist in the workspace Supabase project.
// Row security allows public insert only; nobody public can read the list back.
export async function joinWaitlist(name: string, email: string, phone: string): Promise<JoinResult> {
  const n = name.trim(), e = email.trim().toLowerCase(), p = phone.trim();
  if (n.length < 2 || n.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 200 || p.length > 30) {
    return { ok: false, error: 'Enter your name and a valid email to join the waitlist.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.from('giveaway_waitlist').insert({ name: n, email: e, phone: p || null });
  if (!error) return { ok: true };
  // Unique email: they are already on the list, which is a success for the visitor.
  if (error.code === '23505') return { ok: true, already: true };
  return { ok: false, error: 'Your seat could not be saved just now. Please try again in a moment.' };
}
