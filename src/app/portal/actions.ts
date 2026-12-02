'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = /^[0-9a-f-]{36}$/i;
type Area = 'portal' | 'c'; // clients answer from the portal, staff from the company workspace
const base = (area: Area, slug: string) => (area === 'portal' ? `/portal/${slug}/requests` : `/c/${slug}/requests`);

export async function sendRequest(slug: string, formData: FormData) {
  const title = text(formData, 'title'), body = text(formData, 'body');
  const back = base('portal', slug);
  if (title.length < 3 || title.length > 160 || body.length > 4000) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company) redirect('/login');
  const { data, error } = await supabase.from('client_requests').insert({ company_id: company.id, requested_by: user.id, title, body: body || null }).select('id').single();
  revalidatePath(back);
  redirect(error || !data ? `${back}?error=1` : `${back}/${data.id}`);
}

export async function reply(area: Area, slug: string, id: string, formData: FormData) {
  const body = text(formData, 'body'), back = `${base(area, slug)}/${id}`;
  if (!uuid.test(id) || !body || body.length > 4000) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase.from('client_request_replies').insert({ request_id: id, author_id: user.id, body });
  revalidatePath(back);
  redirect(`${back}${error ? '?error=1' : ''}`);
}

export async function setRequestStatus(slug: string, id: string, status: 'open' | 'in_progress' | 'closed') {
  const back = `${base('c', slug)}/${id}`;
  if (!uuid.test(id)) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).rpc('set_request_status', { p_id: id, p_status: status });
  revalidatePath(back); revalidatePath(base('c', slug));
  redirect(`${back}${error ? '?error=1' : ''}`);
}

export async function shareDocument(slug: string, id: string, visible: boolean) {
  if (!uuid.test(id)) redirect(`/c/${slug}/documents?error=1`);
  const { error } = await (await createClient()).rpc('set_document_client_visible', { p_id: id, p_visible: visible });
  revalidatePath(`/c/${slug}/documents`);
  redirect(`/c/${slug}/documents${error ? '?error=1' : ''}`);
}

export async function shareProject(slug: string, id: string, visible: boolean) {
  const back = `/c/${slug}/projects/${id}`;
  if (!uuid.test(id)) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).from('projects').update({ client_visible: visible }).eq('id', id);
  revalidatePath(back);
  redirect(`${back}${error ? '?error=1' : ''}`);
}
