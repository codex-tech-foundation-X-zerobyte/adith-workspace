'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';
import { cookies } from 'next/headers';

export async function invite(formData: FormData) {
  const back = String(formData.get('back') ?? '/hq/people');
  const safeBack = back.startsWith('/hq') || back.startsWith('/c/') ? back : '/hq/people'; // never redirect to another site
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke('invite-user', {
    body: { email: String(formData.get('email') ?? '').trim(), company_id: String(formData.get('company_id') ?? ''), role: String(formData.get('role') ?? ''), full_name: String(formData.get('full_name') ?? '').trim().slice(0, 120), job_title: String(formData.get('job_title') ?? '').trim().slice(0, 120), department_id: String(formData.get('department_id') ?? '') || null, hq_access: formData.get('hq_access') === '1', department_admin: formData.get('department_admin') === '1', redirect_to: `${await siteOrigin()}/auth/set-password` },
  });
  let msg = '';
  if (error) {
    // the function answers with a plain-language reason; show it instead of a bare "failed"
    try { msg = String((await (error as unknown as { context: Response }).context.json()).error ?? ''); } catch { msg = /not found|404/i.test(error.message) ? 'The invite function is not deployed yet.' : 'The invite function could not be reached.'; }
  }
  // Direct set-password link: keep it out of the URL/logs. Short-lived
  // httpOnly cookie, read once by InviteLinkBanner on the page we return to.
  if (!error && data?.set_password_link) {
    const jar = await cookies();
    jar.set('invite_link', String(data.set_password_link), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
    jar.set('invite_email', String(data.email ?? ''), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
    if (data?.worker_id) jar.set('invite_worker_id', String(data.worker_id), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
    if (data?.client_id) jar.set('invite_client_id', String(data.client_id), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  }
  revalidatePath(safeBack);
  redirect(`${safeBack}?${error ? `error=1&msg=${encodeURIComponent(msg.slice(0, 200))}` : data?.existing ? 'invited=existing' : 'invited=1'}`);
}
