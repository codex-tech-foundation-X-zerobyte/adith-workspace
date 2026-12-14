'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function login(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
  });
  if (error) redirect('/login?error=1');
  const next = String(formData.get('next') ?? '');
  redirect(next.startsWith('/oauth/authorize?') || /^\/meet\/[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i.test(next) ? next : '/workspace'); // only back to the AI connection page or a meeting link, never to another site
}
