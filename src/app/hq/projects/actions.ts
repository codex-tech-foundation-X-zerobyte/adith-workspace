'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

// HQ/general projects only (Samuel, 21 Dec 2026): the projects the three
// co-founders and their team run together. Company projects are created
// inside their company and never list here. The database enforces it too
// (0061: general projects are HQ-write, company projects stay scoped).
const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const STATUS = ['planning', 'active', 'on_hold', 'done'];

export async function createHqProject(formData: FormData) {
  const name = text(formData, 'name'), description = text(formData, 'description');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || name.length < 2 || name.length > 140 || description.length > 2000) redirect('/hq/projects?error=1');
  const { data, error } = await supabase.from('projects')
    .insert({ scope: 'general', company_id: null, name, description: description || null, owner_id: user.id })
    .select('id').single();
  if (error || !data) redirect('/hq/projects?error=1');
  revalidatePath('/hq/projects');
  redirect(`/hq/projects/${data.id}`);
}

export async function setHqProjectStatus(id: string, formData: FormData) {
  const status = text(formData, 'status');
  if (!STATUS.includes(status)) redirect(`/hq/projects/${id}?error=1`);
  const { error } = await (await createClient()).from('projects').update({ status }).eq('id', id).eq('scope', 'general');
  revalidatePath(`/hq/projects/${id}`); revalidatePath('/hq/projects');
  redirect(`/hq/projects/${id}${error ? '?error=1' : ''}`);
}

export async function createHqProjectTask(id: string, formData: FormData) {
  const title = text(formData, 'title'), due = text(formData, 'due');
  if (!title || title.length > 200) redirect(`/hq/projects/${id}?error=1`);
  const { error } = await (await createClient()).from('tasks')
    .insert({ project_id: id, title, due_date: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null });
  revalidatePath(`/hq/projects/${id}`);
  redirect(`/hq/projects/${id}${error ? '?error=1' : ''}`);
}

// Soft-delete via the database RPC (0064): group owner only for HQ/general
// projects, name typed to confirm, notified, audited, restorable.
export async function deleteHqProject(id: string, formData: FormData) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect('/hq/projects?error=1');
  const { error } = await (await createClient()).rpc('delete_project', { p_id: id, p_confirm_name: text(formData, 'confirm_name') });
  revalidatePath('/hq/projects');
  redirect(`/hq/projects${error ? '?error=delete' : '?deleted=1'}`);
}

export async function restoreHqProject(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect('/hq/projects?error=1');
  const { error } = await (await createClient()).rpc('restore_project', { p_id: id });
  revalidatePath('/hq/projects');
  redirect(`/hq/projects${error ? '?error=delete' : '?restored=1'}`);
}
