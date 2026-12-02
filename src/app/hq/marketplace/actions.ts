'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f-]{36}$/i;
const note = (f: FormData) => String(f.get('note') ?? '').trim().slice(0, 1000);
const done = (to: string, ok: boolean) => { revalidatePath('/hq/marketplace'); revalidatePath('/marketplace'); redirect(ok ? to : `${to}${to.includes('?') ? '&' : '?'}error=1`); };

export async function reviewVendor(id: string, status: 'approved' | 'rejected' | 'suspended', formData: FormData) {
  if (!uuid.test(id)) done('/hq/marketplace', false);
  const { error } = await (await createClient()).rpc('review_vendor', { p_id: id, p_status: status, p_note: note(formData) });
  done('/hq/marketplace', !error);
}

export async function reviewTemplate(id: string, status: 'approved' | 'rejected' | 'delisted', formData: FormData) {
  if (!uuid.test(id)) done('/hq/marketplace', false);
  const { error } = await (await createClient()).rpc('review_template', { p_id: id, p_status: status, p_note: note(formData) });
  done(error ? `/hq/marketplace/templates/${id}` : '/hq/marketplace', !error);
}
