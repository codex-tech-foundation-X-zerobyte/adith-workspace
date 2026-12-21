'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseRepo } from '@/lib/github';

const STATUS = ['planning', 'active', 'on_hold', 'done'];
const TASK = ['todo', 'doing', 'done'];
const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export async function createProject(slug: string, formData: FormData) {
  const name = text(formData, 'name'), description = text(formData, 'description');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company || name.length < 2 || name.length > 140 || description.length > 2000) redirect(`/c/${slug}/projects?error=1`);
  const { data, error } = await supabase.from('projects').insert({ company_id: company.id, name, description: description || null, owner_id: user.id }).select('id').single();
  if (error || !data) redirect(`/c/${slug}/projects?error=1`);
  revalidatePath(`/c/${slug}/projects`);
  redirect(`/c/${slug}/projects/${data.id}`);
}

export async function setProjectStatus(slug: string, id: string, formData: FormData) {
  const status = text(formData, 'status');
  if (!STATUS.includes(status)) redirect(`/c/${slug}/projects/${id}?error=1`);
  const { error } = await (await createClient()).from('projects').update({ status }).eq('id', id);
  revalidatePath(`/c/${slug}/projects/${id}`);
  redirect(`/c/${slug}/projects/${id}${error ? '?error=1' : ''}`);
}

export async function createTask(slug: string, id: string, formData: FormData) {
  const title = text(formData, 'title'), due = text(formData, 'due');
  if (!title || title.length > 200) redirect(`/c/${slug}/projects/${id}?error=1`);
  const { error } = await (await createClient()).from('tasks').insert({ project_id: id, title, due_date: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null });
  revalidatePath(`/c/${slug}/projects/${id}`);
  redirect(`/c/${slug}/projects/${id}${error ? '?error=1' : ''}`);
}

export async function setTaskStatus(slug: string, id: string, taskId: string, formData: FormData) {
  const status = text(formData, 'status');
  if (!TASK.includes(status)) redirect(`/c/${slug}/projects/${id}?error=1`);
  const { error } = await (await createClient()).from('tasks').update({ status }).eq('id', taskId).eq('project_id', id);
  revalidatePath(`/c/${slug}/projects/${id}`);
  redirect(`/c/${slug}/projects/${id}${error ? '?error=1' : ''}`);
}

export async function linkRepo(slug: string, id: string, formData: FormData) {
  const back = `/c/${slug}/projects/${id}`;
  const repo = parseRepo(text(formData, 'repo'));
  if (!/^[0-9a-f-]{36}$/i.test(id) || !repo) redirect(`${back}?error=repo`);
  const { error } = await (await createClient()).from('projects').update({ github_repo: repo }).eq('id', id);
  revalidatePath(back);
  redirect(`${back}${error ? '?error=1' : ''}`);
}

export async function unlinkRepo(slug: string, id: string) {
  const back = `/c/${slug}/projects/${id}`;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).from('projects').update({ github_repo: null }).eq('id', id);
  revalidatePath(back);
  redirect(`${back}${error ? '?error=1' : ''}`);
}

// Soft-delete via the database RPC (0064): only this company's own admin,
// name typed to confirm, notified, audited, restorable from Deleted projects.
export async function deleteProject(slug: string, id: string, formData: FormData) {
  const back = `/c/${slug}/projects`;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).rpc('delete_project', { p_id: id, p_confirm_name: text(formData, 'confirm_name') });
  revalidatePath(back); revalidatePath(`/c/${slug}`);
  redirect(`${back}${error ? '?error=delete' : '?deleted=1'}`);
}

export async function restoreProject(slug: string, id: string) {
  const back = `/c/${slug}/projects`;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).rpc('restore_project', { p_id: id });
  revalidatePath(back); revalidatePath(`/c/${slug}`);
  redirect(`${back}${error ? '?error=delete' : '?restored=1'}`);
}
