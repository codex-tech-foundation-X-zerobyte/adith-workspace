'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';

// Removes a client's access to a company. Only the client role can be removed here; the database decides who may.
export async function revokeClient(back: string, membershipId: string) {
  if (!/^\/(hq|c\/[a-z0-9-]+)\/clients$/.test(back) || !/^[0-9a-f-]{36}$/i.test(membershipId)) redirect('/login');
  const { error } = await (await createClient()).from('memberships').delete().eq('id', membershipId).eq('role', 'client');
  revalidatePath(back);
  redirect(`${back}?${error ? 'error=1' : 'revoked=1'}`);
}

const uuidRe = /^[0-9a-f-]{36}$/i;
const backOk = (back: string) => /^\/(hq|c\/[a-z0-9-]+)\/clients$/.test(back);

// Disable or re-enable a client (Batch F). The database decides who may:
// the company's own admin or the group owner, never a read-only co-founder.
// Disabled clients cannot sign in with their client ID and their portal
// scope closes; the membership stays so re-enabling restores everything.
export async function setClientAccess(back: string, userId: string, companyId: string, enabled: boolean) {
  if (!backOk(back) || !uuidRe.test(userId) || !uuidRe.test(companyId)) redirect('/login');
  const { error } = await (await createClient()).rpc('set_client_access', { p_user: userId, p_company: companyId, p_enabled: enabled });
  revalidatePath(back);
  redirect(`${back}?${error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 200))}` : 'saved=1'}`);
}

// Fresh 24-hour set-password link for a client, shown once to the admin to
// copy and send (same method as invites; no email is sent). The edge
// function re-checks can_reset_password_for.
export async function resetClientPassword(back: string, userId: string) {
  if (!backOk(back) || !uuidRe.test(userId)) redirect('/login');
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke('invite-user', {
    body: { action: 'reset_link', user_id: userId, redirect_to: `${await siteOrigin()}/auth/set-password` },
  });
  if (error || !data?.set_password_link) {
    let msg = 'The reset link could not be generated. Try again.';
    try { msg = String((await (error as unknown as { context: Response }).context.json()).error ?? msg); } catch { /* keep default */ }
    redirect(`${back}?error=1&msg=${encodeURIComponent(msg.slice(0, 200))}`);
  }
  const jar = await cookies();
  jar.set('invite_link', String(data.set_password_link), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  jar.set('invite_email', String(data.email ?? ''), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  if (data?.client_id) jar.set('invite_client_id', String(data.client_id), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  revalidatePath(back);
  redirect(`${back}?reset=1`);
}
