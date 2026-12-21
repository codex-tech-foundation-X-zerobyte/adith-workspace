'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createHash } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';

// Sign in with email OR worker ID (e.g. SEPHRY-K7M2QX), same password either
// way. A worker ID is mapped to its account server-side only; the email is
// never shown, failures are generic, and attempts are rate-limited per
// identifier and per IP so IDs cannot be probed. Signing in grants nothing
// by itself: memberships and grants decide access after login.
const WORKER_ID = /^[A-Z]{2,10}-[A-Z0-9]{6}$/;
const CLIENT_ID = /^[A-Z]{2,10}-CLI-[A-Z0-9]{6}$/;
const MAX_FAILURES = 10;
const WINDOW_MIN = 15;

function keyHash(value: string) {
  const salt = process.env.DEVICE_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || 'adith';
  return createHash('sha256').update(`${salt}:${value}`).digest('hex');
}

export async function login(formData: FormData) {
  const identifier = String(formData.get('identifier') ?? formData.get('email') ?? '').trim();
  const secret = String(formData.get('password') ?? '');
  const next = String(formData.get('next') ?? '');
  const fail = () => redirect(`/login?error=1${next ? `&next=${encodeURIComponent(next)}` : ''}`);
  if (!identifier || !secret) fail();

  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const idKey = keyHash(`id:${identifier.toUpperCase()}`);
  const ipKey = keyHash(`ip:${ip}`);
  let admin: ReturnType<typeof adminClient> | null = null;
  try { admin = adminClient(); } catch { admin = null; }
  if (admin) {
    const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
    const { data: recent } = await admin.from('login_attempts')
      .select('key_hash').in('key_hash', [idKey, ipKey]).eq('succeeded', false).gte('attempted_at', since);
    const failures = (k: string) => (recent ?? []).filter((r) => r.key_hash === k).length;
    if (failures(idKey) >= MAX_FAILURES || failures(ipKey) >= MAX_FAILURES * 3) fail();
  }
  const record = async (succeeded: boolean) => {
    if (!admin) return;
    await admin.from('login_attempts').insert([
      { key_hash: idKey, succeeded }, { key_hash: ipKey, succeeded },
    ]).then(() => undefined, () => undefined);
  };

  let email = identifier;
  if (!identifier.includes('@')) {
    const workerId = identifier.toUpperCase().replace(/\s+/g, '');
    if ((!WORKER_ID.test(workerId) && !CLIENT_ID.test(workerId)) || !admin) { await record(false); fail(); }
    const { data } = CLIENT_ID.test(workerId)
      ? await admin!.rpc('client_login_email', { p_client_id: workerId })
      : await admin!.rpc('worker_login_email', { p_worker_id: workerId });
    if (!data) { await record(false); fail(); }
    email = String(data);
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: secret });
  await record(!error);
  if (error) fail();
  redirect(next.startsWith('/oauth/authorize?') || /^\/meet\/[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i.test(next) ? next : '/workspace'); // only back to the AI connection page or a meeting link, never to another site
}
