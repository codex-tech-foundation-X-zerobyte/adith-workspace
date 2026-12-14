'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f-]{36}$/i, BACK = /^\/(hq|c\/[a-z0-9-]+)\/hr$/, date = /^\d{4}-\d{2}-\d{2}$/;

// Every action returns to the same page with a plain message. The database makes the real decisions and explains refusals in words.
function done(back: string, ok?: string, err?: string): never {
  if (!BACK.test(back)) redirect('/login');
  revalidatePath(back);
  const q = new URLSearchParams(); if (ok) q.set('ok', ok); if (err) q.set('err', err.slice(0, 220));
  redirect(`${back}?${q}`);
}
const text = (f: FormData, k: string, max = 300) => String(f.get(k) ?? '').trim().slice(0, max);
const bad = (back: string, msg: string): never => done(back, undefined, msg);
const id = (v: string, back: string) => (uuid.test(v) ? v : bad(back, 'That did not work. Reload the page and try again.'));
const explain = (m: string) => (m.includes('check constraint') ? 'Check the dates and the note (up to 300 characters).' : m);

export async function requestLeave(back: string, fixedCompany: string | null, f: FormData) {
  const company = fixedCompany ?? text(f, 'company_id'), start = text(f, 'starts_on', 10), end = text(f, 'ends_on', 10);
  if (!uuid.test(company)) bad(back, 'Choose a company.');
  if (!date.test(start) || !date.test(end)) bad(back, 'Enter both dates.');
  const { error } = await (await createClient()).rpc('hr_request_leave', { p_company: company, p_type: text(f, 'leave_type', 20), p_start: start, p_end: end, p_note: text(f, 'note') || null });
  done(back, error ? undefined : 'Leave request sent to HR.', error ? explain(error.message) : undefined);
}
export async function cancelLeave(back: string, lid: string) {
  const { error } = await (await createClient()).rpc('hr_cancel_leave', { p_id: id(lid, back) });
  done(back, error ? undefined : 'Leave cancelled.', error?.message);
}
export async function decideLeave(back: string, lid: string, decision: 'approved' | 'rejected', f: FormData) {
  const { error } = await (await createClient()).rpc('hr_decide_leave', { p_id: id(lid, back), p_decision: decision, p_note: text(f, 'note', 500) || null });
  done(back, error ? undefined : decision === 'approved' ? 'Leave approved.' : 'Leave refused.', error?.message);
}
export async function startOnboarding(back: string, fixedCompany: string | null, f: FormData) {
  const company = fixedCompany ?? text(f, 'company_id'), start = text(f, 'starts_on', 10);
  if (!uuid.test(company)) bad(back, 'Choose a company.');
  const { error } = await (await createClient()).rpc('hr_start_onboarding', { p_company: company, p_name: text(f, 'person_name', 120), p_role: text(f, 'role_title', 120) || null, p_start: date.test(start) ? start : null });
  done(back, error ? undefined : 'Onboarding started with the standard checklist.', error?.message);
}
export async function setTask(back: string, tid: string, doneNow: boolean) {
  const { error } = await (await createClient()).rpc('hr_set_task', { p_id: id(tid, back), p_done: doneNow });
  done(back, undefined, error?.message);
}
export async function setStage(back: string, aid: string, f: FormData) {
  const { error } = await (await createClient()).rpc('hr_set_stage', { p_id: id(aid, back), p_stage: text(f, 'stage', 20) });
  done(back, error ? undefined : 'Application moved.', error?.message);
}
export async function addHrOfficer(back: string, f: FormData) {
  const email = text(f, 'email', 200).toLowerCase(), company = text(f, 'company_id');
  const supabase = await createClient(), { data: p } = await supabase.from('profiles').select('id').ilike('email', email).maybeSingle();
  if (!p) bad(back, 'No one with that email has an account yet. Invite them first.');
  const { error } = await supabase.from('hr_members').insert({ user_id: p!.id, company_id: uuid.test(company) ? company : null });
  done(back, error ? undefined : 'Added as an HR officer.', error ? (error.code === '23505' ? 'They are already an HR officer there.' : 'Only HQ can change HR officers.') : undefined);
}
export async function removeHrOfficer(back: string, mid: string) {
  const { error } = await (await createClient()).from('hr_members').delete().eq('id', id(mid, back));
  done(back, error ? undefined : 'Removed.', error ? 'Only HQ can change HR officers.' : undefined);
}

// An appeal: HR lifts a block on an applicant (device, email and phone together) and their attempts start again.
export async function liftBlock(back: string, group: string) {
  const { error } = await (await createClient()).rpc('careers_lift_block', { p_group: id(group, back) });
  done(back, error ? undefined : 'Block lifted. The applicant has their attempts again.', error?.message);
}
