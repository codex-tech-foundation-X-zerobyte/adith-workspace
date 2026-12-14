import { createClient } from '@supabase/supabase-js';

// Server-only client with the service key. It bypasses row security, so it is used for exactly one thing: the careers
// interview, where the score must come from this server and never from a browser. Never import this from a client component.
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
