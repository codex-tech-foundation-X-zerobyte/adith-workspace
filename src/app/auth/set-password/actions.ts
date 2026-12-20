'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function setPassword(formData: FormData) {
  const pw = String(formData.get('password') ?? ''), again = String(formData.get('again') ?? '');
  if (pw.length < 10) redirect('/auth/set-password?error=short');
  if (pw !== again) redirect('/auth/set-password?error=match');
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.updateUser({ password: pw });
  if (error) redirect('/auth/set-password?error=failed');
  // profile collected on first sign-in; only their own row, email untouched
  if (user) {
    const field = (n: string, max: number) => String(formData.get(n) ?? '').trim().slice(0, max) || null;
    await supabase.from('profiles').update({
      full_name: field('full_name', 120), job_title: field('job_title', 120),
      phone: field('phone', 40), location: field('location', 120), skills: field('skills', 500), bio: field('bio', 1000),
    }).eq('id', user.id);
  }
  redirect('/workspace');
}
