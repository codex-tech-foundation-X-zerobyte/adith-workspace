'use server';
import { createHash, randomBytes } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import { checkUrlShape, runDueProbes, runProbeForProject } from '@/lib/probe';

const uuid = /^[0-9a-f-]{36}$/i;
const STATUS = ['acknowledged', 'investigating', 'fixing', 'monitoring', 'resolved'];

const backOf = (f: FormData) => { const b = String(f.get('back') ?? ''); return b === '/hq/monitor' || /^\/c\/[a-z0-9-]+\/monitor$/.test(b) ? b : '/hq/monitor'; };
export async function registerProject(formData: FormData) {
  const back = backOf(formData);
  const name = String(formData.get('name') ?? '').trim(), company = String(formData.get('company_id') ?? ''), kind = String(formData.get('kind') ?? 'website');
  const interval = Math.min(60, Math.max(1, Number(formData.get('interval')) || 5));
  if (name.length < 2 || name.length > 80 || !(uuid.test(company) || company === 'hq') || !['website', 'app', 'api'].includes(kind)) redirect(`${back}?tab=setup&error=1`);
  const rawUrl = String(formData.get('url') ?? '').trim(), keyword = String(formData.get('keyword') ?? '').trim().slice(0, 80);
  let url: string | null = null;
  if (rawUrl) { const shape = checkUrlShape(rawUrl); if (!shape.ok) redirect(`${back}?tab=setup&error=${encodeURIComponent(shape.reason)}`); url = shape.url.toString(); }
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('monitor_projects').insert({ company_id: company === 'hq' ? null : company, name, kind, interval_minutes: interval, created_by: user?.id, url, keyword: url && keyword ? keyword : null });
  revalidatePath(back); revalidatePath('/hq/monitor');
  redirect(`${back}?tab=setup&${error ? (error.code === '23505' ? 'error=dup' : 'error=1') : 'added=1'}`);
}

export async function setPaused(id: string, paused: boolean) {
  if (!uuid.test(id)) redirect('/hq/monitor?tab=setup&error=1');
  await (await createClient()).from('monitor_projects').update({ paused }).eq('id', id);
  revalidatePath('/hq/monitor'); redirect('/hq/monitor?tab=setup');
}

// The key is shown once, here, and only its hash is stored.
export async function createKey(_prev: { key?: string; error?: string }, formData: FormData): Promise<{ key?: string; error?: string }> {
  const project = String(formData.get('project') ?? '');
  if (!uuid.test(project)) return { error: 'Pick a project.' };
  const key = `mk_${randomBytes(24).toString('base64url')}`;
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('monitor_keys').insert({ project_id: project, prefix: key.slice(0, 8), token_hash: createHash('sha256').update(key).digest('hex'), created_by: user?.id });
  if (error) return { error: 'The key could not be created. Check your access.' };
  revalidatePath('/hq/monitor');
  return { key };
}

export async function revokeKey(id: string) {
  if (!uuid.test(id)) redirect('/hq/monitor?tab=setup&error=1');
  await (await createClient()).from('monitor_keys').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  revalidatePath('/hq/monitor'); redirect('/hq/monitor?tab=setup');
}

export async function updateIncident(id: string, formData: FormData) {
  const status = String(formData.get('status') ?? ''), note = String(formData.get('note') ?? ''), root = String(formData.get('root_cause') ?? '');
  if (!uuid.test(id) || !STATUS.includes(status)) redirect('/hq/monitor?error=1');
  const { error } = await (await createClient()).rpc('monitor_update_incident', { p_id: id, p_status: status, p_note: note || null, p_root_cause: root || null });
  revalidatePath('/hq/monitor');
  redirect(`/hq/monitor?i=${id}${error ? `&error=${encodeURIComponent(error.message.slice(0, 160))}` : '&saved=1'}`);
}

// "Check now": visits every site straight away instead of waiting for the schedule. HQ only.
export async function checkNow() {
  const a = await getAccess();
  if (!a?.isHq) redirect('/hq/monitor?error=1');
  let msg = 'checked=0';
  try { const r = await runDueProbes(true); msg = `checked=${r.checked}&down=${r.down}`; } catch { redirect('/hq/monitor?error=' + encodeURIComponent('The checks could not run. Check SUPABASE_SERVICE_ROLE_KEY.')); }
  revalidatePath('/hq/monitor'); redirect(`/hq/monitor?${msg}`);
}

// "Ping": checks this one project right now instead of waiting for the schedule. HQ only, like Check now.
export async function pingProject(id: string) {
  if (!uuid.test(id)) redirect('/hq/monitor?error=1');
  const a = await getAccess();
  if (!a?.isHq) redirect(`/hq/monitor/p/${id}?error=ping`);
  let msg: string;
  try {
    const r = await runProbeForProject(id);
    msg = r.ok ? `ping=ok&ms=${r.latency ?? ''}&code=${r.status ?? ''}` : `ping=down&why=${encodeURIComponent((r.error ?? 'No answer.').slice(0, 160))}`;
  } catch { msg = 'ping=down&why=' + encodeURIComponent('The check could not run. Check SUPABASE_SERVICE_ROLE_KEY.'); }
  revalidatePath(`/hq/monitor/p/${id}`); revalidatePath('/hq/monitor');
  redirect(`/hq/monitor/p/${id}?${msg}`);
}

// The date a domain renews (it cannot be read reliably from outside, so an admin types it in). Company admins and HQ only; the database checks.
export async function setDomainExpiry(id: string, formData: FormData) {
  if (!uuid.test(id)) redirect('/hq/monitor');
  const raw = String(formData.get('domain_expires') ?? '').trim();
  if (raw !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) redirect(`/hq/monitor/p/${id}?error=date`);
  const { error } = await (await createClient()).rpc('monitor_set_expiry', { p_project: id, p_domain: raw || null });
  revalidatePath(`/hq/monitor/p/${id}`);
  redirect(`/hq/monitor/p/${id}${error ? '?error=date' : '?saved=1'}`);
}

export async function deleteMonitorProject(id: string) {
  if (!uuid.test(id)) redirect('/hq/monitor?tab=setup&error=1');
  const { data, error } = await (await createClient()).from('monitor_projects').delete().eq('id', id).select('id');
  revalidatePath('/hq/monitor');
  redirect(`/hq/monitor?tab=setup${error || !data?.length ? '&error=1' : ''}`);
}
