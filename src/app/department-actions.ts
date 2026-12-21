'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

// Placement management. Every action goes through a database RPC that checks
// the caller: HQ/company_admin manage all departments, a department admin
// manages only their own, and nobody can make themselves department admin.
const uuid = /^[0-9a-f-]{36}$/i;
const safeBack = (back: string) =>
  /^\/c\/[a-z0-9-]+\/(department|departments|people)(\?d=[0-9a-f-]{36})?$/.test(back) ||
  /^\/hq\/access(\?u=[0-9a-f-]{36})?$/.test(back) ? back : '/workspace';
const join = (back: string, q: string) => `${back}${back.includes('?') ? '&' : '?'}${q}`;

export async function placeInDepartment(back: string, formData: FormData) {
  const b = safeBack(back);
  const membership = String(formData.get('membership_id') ?? '');
  const department = String(formData.get('department_id') ?? '');
  if (!uuid.test(membership) || !uuid.test(department)) redirect(join(b, 'error=1'));
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_place', {
    p_membership: membership, p_department: department,
    p_is_admin: formData.get('is_admin') === '1',
    p_primary: formData.get('is_primary') === '1',
  });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 160))}` : 'saved=1'));
}

export async function removeFromDepartment(back: string, formData: FormData) {
  const b = safeBack(back);
  const membership = String(formData.get('membership_id') ?? '');
  const department = String(formData.get('department_id') ?? '');
  if (!uuid.test(membership) || !uuid.test(department)) redirect(join(b, 'error=1'));
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_remove', { p_membership: membership, p_department: department });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 160))}` : 'saved=1'));
}

export async function setDepartmentTools(back: string, formData: FormData) {
  const b = safeBack(back);
  const department = String(formData.get('department_id') ?? '');
  if (!uuid.test(department)) redirect(join(b, 'error=1'));
  const tools = formData.getAll('tools').map(String);
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_set_tools', { p_department: department, p_tools: tools });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 160))}` : 'saved=1'));
}
