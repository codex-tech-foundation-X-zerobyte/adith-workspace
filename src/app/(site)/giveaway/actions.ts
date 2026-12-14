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
