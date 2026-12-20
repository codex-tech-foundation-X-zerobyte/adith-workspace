'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

// RLS already limits office_notifications updates to the recipient's own rows.
export async function markRead(id: string, back: string) {
  const supabase = await createClient();
  await supabase.from('office_notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null);
  revalidatePath(back);
  redirect(back);
}

export async function markAllRead(back: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) await supabase.from('office_notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', user.id).is('read_at', null);
  revalidatePath(back);
  redirect(back);
}
