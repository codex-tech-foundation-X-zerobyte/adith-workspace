'use client';
import { createBrowserClient } from '@supabase/ssr';

// Supabase client for code that runs in the browser (live chat, call signalling). It uses the signed-in session from cookies.
let client: ReturnType<typeof createBrowserClient> | null = null;
export function browserClient() {
  return (client ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!));
}
