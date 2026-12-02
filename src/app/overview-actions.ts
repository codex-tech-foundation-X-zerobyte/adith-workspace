'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

// "Approve" button on the overview. The database still decides: only an approver who is not the requester may do it.
export async function approveRequest(back: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^\/(hq|c\/[a-z0-9-]+)$/.test(back)) redirect('/workspace');
  await (await createClient()).rpc('decide_approval', { p_id: id, p_status: 'approved', p_note: null });
  revalidatePath(back);
  redirect(back);
}
