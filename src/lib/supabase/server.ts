import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

// Supabase client for server code (pages, server actions). It reads the signed-in user from cookies.
export async function createClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* called from a page: middleware refreshes the session instead */ }
      },
    },
  });
}

import { createClient as createAnonClient } from '@supabase/supabase-js';

// Public pages: no cookies, so Next can cache/ISR them instead of rendering
// every visit from scratch. RLS still applies as the anon role.
export function publicClient() {
  return createAnonClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
