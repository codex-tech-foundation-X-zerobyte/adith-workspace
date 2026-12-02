'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export async function postMessage(slug: string, channelName: string, channelId: string, formData: FormData) {
  const body = text(formData, 'body');
  const back = `/c/${slug}/chat?ch=${encodeURIComponent(channelName)}`;
  if (!body || body.length > 4000 || !/^[0-9a-f-]{36}$/i.test(channelId)) redirect(back);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase.from('messages').insert({ channel_id: channelId, author_id: user.id, body });
  revalidatePath(`/c/${slug}/chat`);
  redirect(error ? `${back}&error=1` : back);
}

export async function createChannel(slug: string, formData: FormData) {
  const name = text(formData, 'name').toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}$/.test(name)) redirect(`/c/${slug}/chat?error=name`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company) redirect('/login');
  const { error } = await supabase.from('channels').insert({ company_id: company.id, name, created_by: user.id });
  revalidatePath(`/c/${slug}/chat`);
  redirect(error ? `/c/${slug}/chat?error=1` : `/c/${slug}/chat?ch=${name}`);
}
