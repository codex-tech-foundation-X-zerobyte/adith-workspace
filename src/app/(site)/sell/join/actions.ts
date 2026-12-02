'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function joinAsSeller(formData: FormData) {
  const name = String(formData.get('name') ?? '').trim(), email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (name.length < 2 || name.length > 80 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 10 || password.length > 72) redirect('/sell/join?error=1');
  const { error } = await (await createClient()).auth.signUp({ email, password, options: { data: { full_name: name } } });
  // the same message whether or not the email already exists, so the form cannot be used to find out who has an account
  redirect(error ? '/sell/join?error=2' : '/sell/join?sent=1');
}
