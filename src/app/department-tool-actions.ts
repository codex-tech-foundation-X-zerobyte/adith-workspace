'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { SPECIALIST_BY_KEY } from '@/lib/departmentToolCatalog';
import { promises as dns } from 'node:dns';

// Specialist department tools + department check-in actions. Rights are
// enforced in the database (department_records RLS, dept_check_in RPC);
// these actions only shape input and report honestly.
const uuid = /^[0-9a-f-]{36}$/i;
const safeBack = (back: string) =>
  /^\/c\/[a-z0-9-]+\/(department|office|tools\/[a-z-]+)(\?d=[0-9a-f-]{36})?$/.test(back) ? back : '/workspace';
const join = (back: string, q: string) => `${back}${back.includes('?') ? '&' : '?'}${q}`;
const s = (f: FormData, k: string, max = 4000) => String(f.get(k) ?? '').trim().slice(0, max);

export async function createDepartmentRecord(back: string, toolKey: string, formData: FormData) {
  const b = safeBack(back);
  const tool = SPECIALIST_BY_KEY.get(toolKey);
  const department = s(formData, 'department_id', 80);
  const title = s(formData, 'title', 300);
  if (!tool?.kind || !uuid.test(department) || !title) redirect(join(b, 'error=1&msg=Title%20is%20required.'));
  const fields: Record<string, string> = { ...(tool!.preset ?? {}) };
  for (const f of tool!.fields ?? []) {
    const v = s(formData, `f_${f.key}`, f.type === 'textarea' ? 8000 : 500);
    if (f.required && !v) redirect(join(b, `error=1&msg=${encodeURIComponent(`${f.label} is required.`)}`));
    if (v) fields[f.key] = v;
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const assignee = s(formData, 'assignee_id', 80);
  const { data: dept } = await supabase.from('departments').select('company_id').eq('id', department).maybeSingle();
  if (!dept) redirect(join(b, 'error=1&msg=Department%20not%20found.'));
  const { error } = await supabase.from('department_records').insert({
    department_id: department, kind: tool!.kind, title,
    stage: tool!.stages?.[0] ?? 'New', fields,
    assignee_id: uuid.test(assignee) ? assignee : null,
    due_date: s(formData, 'due_date', 20) || null, created_by: user!.id,
    company_id: dept!.company_id,
  });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 160))}` : 'saved=1'));
}

export async function updateDepartmentRecord(back: string, id: string, formData: FormData) {
  const b = safeBack(back);
  if (!uuid.test(id)) redirect(join(b, 'error=1'));
  const patch: Record<string, unknown> = {};
  const stage = s(formData, 'stage', 80);
  if (stage) patch.stage = stage;
  if (formData.has('assignee_id')) {
    const a = s(formData, 'assignee_id', 80);
    patch.assignee_id = uuid.test(a) ? a : null;
  }
  if (formData.has('due_date')) patch.due_date = s(formData, 'due_date', 20) || null;
  const supabase = await createClient();
  const { data, error } = await supabase.from('department_records')
    .update(patch).eq('id', id).select('id');
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error || !data?.length
    ? `error=1&msg=${encodeURIComponent(error?.message.slice(0, 160) || 'Update refused.')}` : 'saved=1'));
}

export async function deleteDepartmentRecord(back: string, id: string) {
  const b = safeBack(back);
  if (!uuid.test(id)) redirect(join(b, 'error=1'));
  const supabase = await createClient();
  const { data, error } = await supabase.from('department_records')
    .delete().eq('id', id).select('id');
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error || !data?.length
    ? 'error=1&msg=Delete%20refused.%20Only%20the%20department%20admin%20or%20a%20company%20admin%20can%20delete%20records.' : 'saved=1'));
}

// Department check-in: go to your department, open your office, state how
// long you will stay (from time to time). Founders are exempt in the UI;
// the RPC still refuses check-in to a department you do not belong to.
export async function departmentCheckIn(back: string, formData: FormData) {
  const b = safeBack(back);
  const department = s(formData, 'department_id', 80);
  const from = s(formData, 'planned_from', 40);
  const until = s(formData, 'planned_until', 40);
  const status = s(formData, 'status', 20) || 'online';
  if (!uuid.test(department) || !from || !until)
    redirect(join(b, 'error=1&msg=State%20how%20long%20you%20will%20stay%3A%20from%20time%20and%20to%20time.'));
  // Times are entered in Africa/Lagos; store as instants.
  const toIso = (v: string) => new Date(`${v}:00+01:00`).toISOString();
  let pFrom: string, pUntil: string;
  try { pFrom = toIso(from); pUntil = toIso(until); }
  catch { redirect(join(b, 'error=1&msg=Those%20times%20do%20not%20read%20as%20dates.')); }
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_check_in', {
    p_department: department, p_from: pFrom!, p_until: pUntil!,
    p_focus: s(formData, 'focus', 300) || null, p_status: status,
  });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 160))}` : 'saved=1'));
}

// Extra hours: after official checkout, working again is not a second
// official check-in. It is tracked separately (not paid hourly) for a
// possible bonus/award, and never touches the daily report.
export async function departmentStartExtraHours(back: string, formData: FormData) {
  const b = safeBack(back);
  const department = s(formData, 'department_id', 80);
  if (!uuid.test(department)) redirect(join(b, 'error=1&msg=Department%20not%20found.'));
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_start_extra_hours', {
    p_department: department, p_focus: s(formData, 'focus', 300) || null,
  });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 200))}` : 'saved=1'));
}

export async function departmentStopExtraHours(back: string, formData: FormData) {
  const b = safeBack(back);
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_stop_extra_hours', {
    p_note: s(formData, 'note', 8000) || null,
  });
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 200))}` : 'saved=1'));
}

export async function departmentCheckOut(back: string) {
  const b = safeBack(back);
  const supabase = await createClient();
  const { error } = await supabase.rpc('dept_check_out');
  revalidatePath(b.split('?')[0]);
  redirect(join(b, error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 160))}` : 'saved=1'));
}

// Server-side utilities for the Security Lab. Public https hosts only;
// private/loopback/link-local targets are refused (no SSRF into the host).
function publicHttps(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 169 && b === 254)) return null;
  }
  if (host.includes(':')) return null; // no raw IPv6 targets
  return u;
}

export async function analyzeHeaders(rawUrl: string): Promise<{ ok: boolean; text: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, text: 'Sign in required.' };
  const u = publicHttps(rawUrl.trim());
  if (!u) return { ok: false, text: 'Enter a public https:// URL. Private and local addresses are refused.' };
  try {
    const res = await fetch(u, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'ADITH-Security-Lab/1.0' } });
    const wanted = ['strict-transport-security', 'content-security-policy', 'x-content-type-options',
      'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy',
      'server', 'x-powered-by', 'cache-control', 'content-type'];
    const lines = [`${u.href} → HTTP ${res.status}`];
    let score = 0;
    for (const h of wanted) {
      const v = res.headers.get(h);
      const security = !['server', 'x-powered-by', 'cache-control', 'content-type'].includes(h);
      if (security && v) score++;
      lines.push(`${v ? '✓' : '✗'} ${h}: ${v ?? '(missing)'}`);
    }
    lines.push('', `Security headers present: ${score}/7. Save this into Configuration audits with the scope and score.`);
    return { ok: true, text: lines.join('\n') };
  } catch {
    return { ok: false, text: 'Could not reach that URL from the server (timeout or connection refused).' };
  }
}

export async function inspectDns(rawHost: string): Promise<{ ok: boolean; text: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, text: 'Sign in required.' };
  const host = rawHost.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || host.endsWith('.local') || host.endsWith('.internal'))
    return { ok: false, text: 'Enter a public domain name, e.g. zerobytebusiness.com.ng' };
  const lines: string[] = [`DNS records for ${host}`];
  const ask = async (label: string, fn: () => Promise<unknown>) => {
    try {
      const r = await fn();
      const flat = Array.isArray(r) ? r.map((x) => typeof x === 'object' ? JSON.stringify(x) : String(x)) : [String(r)];
      lines.push(`${label}: ${flat.length ? flat.join('  ·  ') : '(none)'}`);
    } catch { lines.push(`${label}: (none / lookup failed)`); }
  };
  await Promise.all([
    ask('A', () => dns.resolve4(host)), ask('AAAA', () => dns.resolve6(host)),
    ask('MX', async () => (await dns.resolveMx(host)).map((m) => `${m.priority} ${m.exchange}`)),
    ask('TXT', async () => (await dns.resolveTxt(host)).map((t) => t.join(''))),
    ask('CNAME', () => dns.resolveCname(host)), ask('NS', () => dns.resolveNs(host)),
  ]);
  return { ok: true, text: lines.join('\n') };
}
