'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';

const uuid = /^[0-9a-f-]{36}$/i;
const BACK = /^(\/hq\/people\/[0-9a-f-]{36}|\/c\/[a-z0-9-]+\/people\/[0-9a-f-]{36}|\/hq\/access)$/;
const go = (back: string, qs: string): never => {
  const safe = BACK.test(back) ? back : '/hq/people';
  revalidatePath(safe);
  redirect(`${safe}?${qs}`);
};

// Admin password reset / resend invite: generates a fresh 24-hour
// set-password link for the member and shows it once to the admin to copy
// and send (same Codex method as invites; no email is sent). The edge
// function re-checks can_reset_password_for: group owner, or a real admin
// of the member's company. A read-only co-founder cannot.
export async function resetPasswordLink(back: string, targetUserId: string) {
  if (!uuid.test(targetUserId)) go(back, 'error=1&msg=' + encodeURIComponent('That person could not be found.'));
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke('invite-user', {
    body: { action: 'reset_link', user_id: targetUserId, redirect_to: `${await siteOrigin()}/auth/set-password` },
  });
  let msg = '';
  if (error) {
    try { msg = String((await (error as unknown as { context: Response }).context.json()).error ?? ''); }
    catch { msg = 'The reset link could not be generated. Try again.'; }
    go(back, `error=1&msg=${encodeURIComponent(msg.slice(0, 200))}`);
  }
  if (data?.set_password_link) {
    const jar = await cookies();
    jar.set('invite_link', String(data.set_password_link), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
    jar.set('invite_email', String(data.email ?? ''), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
    if (data?.worker_id) jar.set('invite_worker_id', String(data.worker_id), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
    if (data?.client_id) jar.set('invite_client_id', String(data.client_id), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  }
  go(back, 'reset=1');
}

const ROLES = ['company_admin', 'manager', 'member', 'client', 'vendor'];

// Change a member's role in their company. Database guard (0055) means
// only that company's real admin (or group-owner bootstrap) can do this;
// a read-only co-founder's update is refused there. Never your own row.
export async function changeMemberRole(back: string, membershipId: string, formData: FormData) {
  const role = String(formData.get('role') ?? '');
  if (!uuid.test(membershipId) || !ROLES.includes(role)) go(back, 'error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: m } = await supabase.from('memberships').select('user_id, company_id').eq('id', membershipId).maybeSingle();
  if (!user || !m || m.user_id === user.id || !m.company_id) go(back, 'error=1&msg=' + encodeURIComponent('You cannot change your own access here.'));
  const { data, error } = await supabase.from('memberships').update({ role }).eq('id', membershipId).select('id');
  go(back, error || !data?.length ? `error=1&msg=${encodeURIComponent(error?.message.slice(0, 200) || 'That did not work. Check your access.')}` : 'saved=1');
}

// Remove a member's access to their company (not their account, not HQ).
export async function removeMember(back: string, membershipId: string) {
  if (!uuid.test(membershipId)) go(back, 'error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: m } = await supabase.from('memberships').select('user_id, company_id').eq('id', membershipId).maybeSingle();
  if (!user || !m || m.user_id === user.id || !m.company_id) go(back, 'error=1&msg=' + encodeURIComponent('You cannot remove your own access here.'));
  const { data, error } = await supabase.from('memberships').delete().eq('id', membershipId).select('id');
  go(back, error || !data?.length ? `error=1&msg=${encodeURIComponent(error?.message.slice(0, 200) || 'That did not work. Check your access.')}` : 'removed=1');
}
