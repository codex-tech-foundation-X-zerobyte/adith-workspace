'use server';
import { createClient } from '@/lib/supabase/server';

export type SendResult = { ok: boolean; error?: string };
const TOPICS = ['General', 'Start a project', 'Partnership', 'Press'];

// Contact form: topic, optional company, name, email and message. Bots tend to fill the hidden field.
export async function sendMessage(formData: FormData): Promise<SendResult> {
  if (String(formData.get('website') ?? '') !== '') return { ok: true };
  const name = String(formData.get('name') ?? '').trim(), email = String(formData.get('email') ?? '').trim(), message = String(formData.get('message') ?? '').trim();
  const topic = String(formData.get('topic') ?? ''), slug = String(formData.get('company') ?? '');
  if (!name || name.length > 120 || email.length < 5 || email.length > 200 || !email.includes('@') || message.length < 5 || message.length > 4000) return { ok: false, error: 'Please check the form and try again.' };
  const supabase = await createClient();
  let company_id: string | null = null;
  if (slug) { const { data } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle(); company_id = data?.id ?? null; }
  const { error } = await supabase.from('contact_messages').insert({ name, email, message, topic: TOPICS.includes(topic) ? topic : 'General', company_id });
  return error ? { ok: false, error: 'Your message could not be sent. Please try again.' } : { ok: true };
}
