'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

// Removes a client's access to a company. Only the client role can be removed here; the database decides who may.
export async function revokeClient(back: string, membershipId: string) {
  if (!/^\/(hq|c\/[a-z0-9-]+)\/clients$/.test(back) || !/^[0-9a-f-]{36}$/i.test(membershipId)) redirect('/login');
  const { error } = await (await createClient()).from('memberships').delete().eq('id', membershipId).eq('role', 'client');
  revalidatePath(back);
  redirect(`${back}?${error ? 'error=1' : 'revoked=1'}`);
}
