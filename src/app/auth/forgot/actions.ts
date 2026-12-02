'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';

// Always answers the same way, so the page never reveals who has an account.
export async function sendReset(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  if (email) await (await createClient()).auth.resetPasswordForEmail(email, { redirectTo: `${await siteOrigin()}/auth/set-password` });
  redirect('/auth/forgot?sent=1');
}
