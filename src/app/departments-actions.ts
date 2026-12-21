'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

// Adds a department. The database decides who may (company admins and HQ); this only checks the input.
export async function addDepartment(back: string, fixedCompany: string | null, formData: FormData) {
  if (!/^\/(hq|c\/[a-z0-9-]+)\/departments$/.test(back)) redirect('/login');
  const name = String(formData.get('name') ?? '').trim();
  const company = fixedCompany ?? String(formData.get('company') ?? '');
  if (name.length < 2 || name.length > 80 || !/^[0-9a-f-]{36}$/i.test(company)) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase.from('departments').insert({ company_id: company, name, tools: ['overview','department','chat','office','calendar','tasks','projects','decisions','departments','documents','meetings','approvals','presentations'] });
  revalidatePath(back);
  redirect(error ? `${back}?error=${error.code === '23505' ? 'dup' : '1'}` : `${back}?added=1`);
}
