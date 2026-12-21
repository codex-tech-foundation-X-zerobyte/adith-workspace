'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const BACK = '/hq/ai-operations';
const STATUSES = ['submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'accepted', 'rejected', 'withdrawn'];
const FIELDS = ['full_name', 'email', 'phone', 'country', 'state', 'city', 'age', 'education', 'skills', 'experience', 'portfolio', 'github', 'linkedin', 'availability', 'motivation'];

function done(ok?: string, err?: string): never {
  revalidatePath(BACK);
  const q = new URLSearchParams(); if (ok) q.set('ok', ok); if (err) q.set('err', err.slice(0, 200));
  redirect(`${BACK}?${q}`);
}
// The database decides who may change these (HQ only) and records the change in the audit log.
async function change(key: string, edit: (v: any) => any, ok: string) {
  const supabase = await createClient();
  const { data } = await supabase.from('ai_settings').select('value').eq('key', key).maybeSingle();
  if (!data) done(undefined, 'Only HQ can change the AI settings.');
  const { error } = await supabase.rpc('ai_set_setting', { p_key: key, p_value: edit(structuredClone(data!.value)) });
  done(error ? undefined : ok, error?.message);
}
export async function setAutonomy(f: FormData) {
  const n = Number(f.get('level'));
  if (![1, 2, 3, 4].includes(n)) done(undefined, 'Choose a level from 1 to 4.');
  await change('autonomy_level', () => n, `Autonomy level set to ${n}.`);
}
export async function toggleTool(name: string) {
  if (!/^[a-z_]{3,40}$/.test(name)) done(undefined, 'Unknown tool.');
  await change('tools', (v) => { if (!v[name]) return v; v[name].enabled = !v[name].enabled; return v; }, 'Tool updated.');
}
export async function toggleConfirm(status: string) {
  if (!STATUSES.includes(status)) done(undefined, 'Unknown status.');
  await change('confirm_required', (v: string[]) => (v.includes(status) ? v.filter((s) => s !== status) : [...v, status]), 'Confirmation rule updated.');
}
export async function setRequirement(f: FormData) {
  const kw = String(f.get('keyword') ?? '').trim().toLowerCase().slice(0, 30), field = String(f.get('field') ?? ''), required = f.get('required') === 'yes';
  if (!/^[a-z0-9][a-z0-9 -]{1,29}$/.test(kw) || !FIELDS.includes(field)) done(undefined, 'Enter a role keyword such as "developer" and choose a field.');
  await change('recruitment', (v) => {
    const cur: string[] = (v.extra_required?.[kw] ?? []).filter((x: string) => x !== field);
    if (required) cur.push(field);
    v.extra_required = { ...(v.extra_required ?? {}) };
    if (cur.length) v.extra_required[kw] = cur; else delete v.extra_required[kw];
    return v;
  }, required ? `Roles containing "${kw}" now need ${field}.` : `Roles containing "${kw}" no longer need ${field}.`);
}

export async function setInterview(f: FormData) {
  const pass = Math.round(Number(f.get('pass_score'))), questions = Math.round(Number(f.get('questions'))), attempts = Math.round(Number(f.get('attempts'))), retention = Math.round(Number(f.get('retention')));
  if (!(pass >= 50 && pass <= 95) || !(questions >= 4 && questions <= 10) || !(attempts >= 1 && attempts <= 5) || !(retention >= 30 && retention <= 1825)) done(undefined, 'The pass mark must be 50 to 95, the interview 4 to 10 questions the attempts 1 to 5 and the retention 30 to 1825 days.');
  await change('recruitment', (v) => { v.pass_score = pass; v.interview_questions = questions; v.max_attempts = attempts; v.retention_days = retention; return v; }, `Pass mark ${pass}, ${questions} questions, ${attempts} attempts, records kept ${retention} days.`);
}

export async function purgeOld() {
  const supabase = await createClient();
  const { data: st } = await supabase.from('ai_settings').select('value').eq('key', 'recruitment').maybeSingle();
  const days = Number((st?.value as { retention_days?: number } | null)?.retention_days ?? 365);
  const { data, error } = await supabase.rpc('careers_purge', { p_days: days });
  const r = data as { interviews: number; devices: number } | null;
  done(error ? undefined : `Deleted ${r?.interviews ?? 0} old interviews and ${r?.devices ?? 0} device records.`, error?.message);
}

// ---- response style, escalation rules and alerts (the database checks the shapes and that the caller is HQ) ----
export async function setStyle(f: FormData) {
  const tone = String(f.get('tone') ?? ''), length = String(f.get('length') ?? ''), note = String(f.get('note') ?? '').trim().slice(0, 300);
  if (!['professional', 'friendly', 'direct'].includes(tone) || !['brief', 'normal', 'detailed'].includes(length)) done(undefined, 'Choose a tone and a length.');
  await change('style', () => ({ tone, length, note }), 'Response style saved. Connected assistants and the careers interviewer use it from their next conversation.');
}
const CONFIRMABLE = ['add_task', 'set_task_status', 'submit_task', 'submit_application', 'update_application_status', 'update_recruitment_config', 'create_invite', 'add_decision', 'check_in', 'check_out', 'mark_notification_read', 'record_interview_review'];
export async function toggleConfirmTool(tool: string) {
  if (!CONFIRMABLE.includes(tool)) done(undefined, 'Unknown tool.');
  await change('escalation', (v) => { const c: string[] = v.confirm_tools ?? []; v.confirm_tools = c.includes(tool) ? c.filter((x) => x !== tool) : [...c, tool]; return v; }, 'Escalation rule updated.');
}
export async function setLimit(f: FormData) {
  const n = Number(f.get('limit'));
  if (!Number.isInteger(n) || n < 5 || n > 500) done(undefined, 'Enter a whole number from 5 to 500.');
  await change('escalation', (v) => { v.max_changes_per_hour = n; return v; }, `Limit set to ${n} AI changes per person per hour.`);
}
export async function toggleAlert(kind: string) {
  if (!['refused', 'limit_hit', 'errors'].includes(kind)) done(undefined, 'Unknown alert.');
  await change('alerts', (v) => { v[kind] = !v[kind]; return v; }, 'Alert setting updated.');
}
export async function markAlertsRead() {
  const { error } = await (await createClient()).rpc('ai_alerts_mark_read');
  done(error ? undefined : 'Alerts marked as read.', error?.message);
}
