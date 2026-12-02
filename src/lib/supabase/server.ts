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
