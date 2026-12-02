'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export async function setAccent(companyId: string, formData: FormData) {
  const accent = String(formData.get('accent') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(companyId) || !/^#[0-9a-fA-F]{6}$/.test(accent)) redirect('/hq/settings?error=1');
  const { error } = await (await createClient()).from('companies').update({ accent }).eq('id', companyId);
  revalidatePath('/hq', 'layout'); redirect(`/hq/settings?${error ? 'error=1' : 'saved=1'}`);
}
