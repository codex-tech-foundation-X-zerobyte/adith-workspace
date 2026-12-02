'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export async function sendInquiry(slug: string, formData: FormData) {
  const back = `/marketplace/${slug}`;
  if (text(formData, 'website')) redirect(`${back}?sent=1`); // hidden field: only bots fill it, so we quietly ignore them
  const name = text(formData, 'name'), email = text(formData, 'email'), message = text(formData, 'message');
  if (name.length < 2 || name.length > 100 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200 || message.length > 2000) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: t } = await supabase.from('templates').select('id').eq('slug', slug).eq('status', 'approved').maybeSingle();
  if (!t) redirect(`${back}?error=1`);
  const { error } = await supabase.from('template_inquiries').insert({ template_id: t.id, name, email, message: message || null });
  redirect(`${back}${error ? '?error=1' : '?sent=1'}`);
}
