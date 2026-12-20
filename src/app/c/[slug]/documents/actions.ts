'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { randomUUID } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';

const MAX = 25 * 1024 * 1024;
// Only common office and image files; anything else is refused.
const ALLOWED = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export async function uploadDocument(slug: string, formData: FormData) {
  const back = `/c/${slug}/documents`;
  const file = formData.get('file');
  const titleIn = String(formData.get('title') ?? '').trim();
  if (!(file instanceof File) || file.size < 1 || file.size > MAX || !ALLOWED.has(file.type)) redirect(`${back}?error=file`);
  const title = (titleIn || file.name.replace(/\.[^.]+$/, '')).slice(0, 160);
  if (title.length < 2) redirect(`${back}?error=file`);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company) redirect('/login');

  const safe = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'file';
  const path = `${company.id}/${randomUUID()}-${safe}`;
  const up = await supabase.storage.from('documents').upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) redirect(`${back}?error=1`);
  const { error } = await supabase.from('documents').insert({
    company_id: company.id, title, storage_path: path, mime_type: file.type, size_bytes: file.size, uploaded_by: user.id,
  });
  if (error) { await supabase.storage.from('documents').remove([path]); redirect(`${back}?error=1`); }
  revalidatePath(back);
  redirect(`${back}?uploaded=1`);
}

export async function deleteDocument(slug: string, id: string, returnTo?: string) {
  const back = returnTo === '/hq/documents' ? returnTo : `/c/${slug}/documents`;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: doc } = await supabase.from('documents').select('storage_path').eq('id', id).maybeSingle();
  const { error } = await supabase.from('documents').delete().eq('id', id);
  if (!error && doc) await supabase.storage.from('documents').remove([doc.storage_path]);
  revalidatePath(back);
  redirect(`${back}${error ? '?error=1' : ''}`);
}
