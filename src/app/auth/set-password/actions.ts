'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function setPassword(formData: FormData) {
  const pw = String(formData.get('password') ?? ''), again = String(formData.get('again') ?? '');
  if (pw.length < 10) redirect('/auth/set-password?error=short');
  if (pw !== again) redirect('/auth/set-password?error=match');
  const { error } = await (await createClient()).auth.updateUser({ password: pw });
  if (error) redirect('/auth/set-password?error=failed');
  redirect('/workspace');
}
