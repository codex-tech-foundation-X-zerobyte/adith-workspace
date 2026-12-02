'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

// Approve or reject from the Inbox. The database function checks that the person may decide.
export async function decideFromInbox(id: string, decision: 'approved' | 'rejected', formData: FormData) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect('/hq/messages?error=1');
  const note = String(formData.get('note') ?? '').trim().slice(0, 1000);
  const { error } = await (await createClient()).rpc('decide_approval', { p_id: id, p_status: decision, p_note: note });
  revalidatePath('/hq/messages'); revalidatePath('/hq/approvals');
  redirect(error ? '/hq/messages?error=1' : `/hq/messages?i=a-${id}`);
}
