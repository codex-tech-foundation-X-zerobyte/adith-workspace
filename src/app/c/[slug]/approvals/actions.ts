'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = /^[0-9a-f-]{36}$/i;

export async function requestApproval(slug: string, formData: FormData) {
  const title = text(formData, 'title'), details = text(formData, 'details');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company || title.length < 3 || title.length > 160 || details.length > 4000) redirect(`/c/${slug}/approvals?error=1`);
  const { error } = await supabase.from('approvals').insert({ company_id: company.id, title, details: details || null, requested_by: user.id });
  revalidatePath(`/c/${slug}/approvals`);
  redirect(`/c/${slug}/approvals${error ? '?error=1' : ''}`);
}

export async function decide(slug: string, id: string, decision: 'approved' | 'rejected', formData: FormData) {
  if (!uuid.test(id)) redirect(`/c/${slug}/approvals?error=1`);
  const { error } = await (await createClient()).rpc('decide_approval', { p_id: id, p_status: decision, p_note: text(formData, 'note') });
  revalidatePath(`/c/${slug}/approvals`);
  redirect(`/c/${slug}/approvals${error ? '?error=1' : ''}`);
}

export async function cancel(slug: string, id: string) {
  if (!uuid.test(id)) redirect(`/c/${slug}/approvals?error=1`);
  const { error } = await (await createClient()).rpc('cancel_approval', { p_id: id });
  revalidatePath(`/c/${slug}/approvals`);
  redirect(`/c/${slug}/approvals${error ? '?error=1' : ''}`);
}
