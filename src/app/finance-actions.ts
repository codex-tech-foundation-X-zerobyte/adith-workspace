'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseAmount } from '@/lib/financeData';

const uuid = /^[0-9a-f-]{36}$/i, BACK = /^\/(hq|c\/[a-z0-9-]+)\/finance$/, today = () => new Date().toISOString().slice(0, 10);

// Every action goes back to the same page with a plain message. The database makes the real decisions and explains refusals in plain words.
function done(back: string, tab: string, ok?: string, err?: string, r?: string): never {
  if (!BACK.test(back)) redirect('/login');
  revalidatePath(back);
  const q = new URLSearchParams({ tab }); if (r) q.set('r', r); if (ok) q.set('ok', ok); if (err) q.set('err', err.slice(0, 220));
  redirect(`${back}?${q}`);
}
const bad = (back: string, tab: string, msg: string): never => done(back, tab, undefined, msg);
const text = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? '').trim().slice(0, max);
const id = (v: string, back: string, tab: string) => (uuid.test(v) ? v : bad(back, tab, 'That did not work. Reload the page and try again.'));

export async function submitRequest(back: string, fixedCompany: string | null, f: FormData) {
  const company = fixedCompany ?? text(f, 'company_id'), amount = parseAmount(f.get('amount')), dep = text(f, 'department_id');
  if (!uuid.test(company)) bad(back, 'requests', 'Choose a company.');
  if (!amount) bad(back, 'requests', 'Enter the amount as a positive number.');
  const { data, error } = await (await createClient()).rpc('fin_submit', { p_company: company, p_department: uuid.test(dep) ? dep : null, p_title: text(f, 'title', 120), p_details: text(f, 'details'), p_amount: amount, p_category: text(f, 'category', 40) || 'general', p_vendor: text(f, 'vendor', 120), p_needed_by: text(f, 'needed_by') || null });
  if (error) bad(back, 'requests', error.message.includes('check constraint') ? 'Check the title (3 to 120 letters) and the category (letters and numbers).' : error.message);
  done(back, 'requests', 'Request sent to finance.', undefined, String(data));
}
export async function editRequest(back: string, rid: string, f: FormData) {
  const amount = parseAmount(f.get('amount')); if (!amount) bad(back, 'requests', 'Enter the amount as a positive number.');
  const { error } = await (await createClient()).rpc('fin_edit', { p_id: id(rid, back, 'requests'), p_title: text(f, 'title', 120), p_details: text(f, 'details'), p_amount: amount, p_category: text(f, 'category', 40) || 'general', p_vendor: text(f, 'vendor', 120), p_needed_by: text(f, 'needed_by') || null });
  done(back, 'requests', error ? undefined : 'Request updated and sent back to finance.', error?.message, rid);
}
export async function cancelRequest(back: string, rid: string) {
  const { error } = await (await createClient()).rpc('fin_cancel', { p_id: id(rid, back, 'requests') });
  done(back, 'requests', error ? undefined : 'Request cancelled.', error?.message, rid);
}
export async function reviewRequest(back: string, rid: string, version: number, step: string, f: FormData) {
  const decision = text(f, 'decision');
  const { data, error } = await (await createClient()).rpc('fin_review', { p_id: id(rid, back, 'requests'), p_version: version, p_step: step, p_decision: decision, p_note: text(f, 'note', 1000) || null });
  const msg = data === 'approved' ? 'Fully approved. Finance can now pay it.' : decision === 'approved' ? 'Approved and passed to the next step.' : decision === 'returned' ? 'Sent back to the requester.' : 'Rejected.';
  done(back, text(f, 'tab') === 'overview' ? 'overview' : 'requests', error ? undefined : msg, error?.message, rid);
}
export async function payRequest(back: string, rid: string, f: FormData) {
  const amount = parseAmount(f.get('amount')); if (!amount) bad(back, 'requests', 'Enter the amount that was paid.');
  const { error } = await (await createClient()).rpc('fin_pay', { p_id: id(rid, back, 'requests'), p_amount: amount, p_ref: text(f, 'ref', 80) });
  done(back, 'requests', error ? undefined : 'Payment recorded. Someone else in finance now reconciles it.', error?.message, rid);
}
export async function reconcileRequest(back: string, rid: string, f: FormData) {
  const { error } = await (await createClient()).rpc('fin_reconcile', { p_id: id(rid, back, 'requests'), p_note: text(f, 'note', 1000) || null });
  done(back, 'requests', error ? undefined : 'Reconciled. This request is complete.', error?.message, rid);
}
export async function createBudget(back: string, f: FormData) {
  const amount = parseAmount(f.get('amount')), company = text(f, 'company_id'), dep = text(f, 'department_id'), start = text(f, 'starts_on') || today();
  if (!amount || !uuid.test(company)) bad(back, 'budgets', 'Choose a company and enter the amount as a positive number.');
  const { error } = await (await createClient()).from('finance_budgets').insert({ company_id: company, department_id: uuid.test(dep) ? dep : null, category: text(f, 'category', 40).toLowerCase() || null, name: text(f, 'name', 80), period: ['month', 'quarter', 'year'].includes(text(f, 'period')) ? text(f, 'period') : 'month', starts_on: start, amount });
  done(back, 'budgets', error ? undefined : 'Budget added.', error ? 'The budget could not be added. Check the name and that you are a finance manager.' : undefined);
}
export async function archiveBudget(back: string, bid: string) {
  const { error } = await (await createClient()).from('finance_budgets').update({ archived: true }).eq('id', id(bid, back, 'budgets'));
  done(back, 'budgets', error ? undefined : 'Budget archived.', error ? 'That did not work. Check your access.' : undefined);
}
export async function addAllocation(back: string, f: FormData) {
  const amount = parseAmount(f.get('amount')), from = text(f, 'from'), to = text(f, 'to');
  if (!amount || !uuid.test(from) || !uuid.test(to) || from === to) bad(back, 'allocation', 'Choose two different companies and enter the amount as a positive number.');
  const { error } = await (await createClient()).from('finance_allocations').insert({ from_company: from, to_company: to, amount, period_label: text(f, 'period', 20) || today().slice(0, 7), note: text(f, 'note', 300) || null });
  done(back, 'allocation', error ? undefined : 'Allocation recorded.', error ? 'The allocation could not be saved. Only a finance manager of the company paying can record it.' : undefined);
}
export async function removeAllocation(back: string, aid: string) {
  const { error } = await (await createClient()).from('finance_allocations').delete().eq('id', id(aid, back, 'allocation'));
  done(back, 'allocation', error ? undefined : 'Allocation removed.', error ? 'That did not work. Check your access.' : undefined);
}
export async function addRenewal(back: string, f: FormData) {
  const amount = parseAmount(f.get('amount')), company = text(f, 'company_id'), due = text(f, 'next_due');
  if (!amount || !uuid.test(company) || !due) bad(back, 'renewals', 'Choose a company, a due date and enter the amount as a positive number.');
  const { error } = await (await createClient()).from('finance_renewals').insert({ company_id: company, name: text(f, 'name', 100), amount, frequency: ['monthly', 'quarterly', 'yearly'].includes(text(f, 'frequency')) ? text(f, 'frequency') : 'yearly', next_due: due, critical: f.get('critical') === 'on' });
  done(back, 'renewals', error ? undefined : 'Renewal added.', error ? 'The renewal could not be added. Check the name and your access.' : undefined);
}
export async function archiveRenewal(back: string, rid: string) {
  const { error } = await (await createClient()).from('finance_renewals').update({ archived: true }).eq('id', id(rid, back, 'renewals'));
  done(back, 'renewals', error ? undefined : 'Renewal removed.', error ? 'That did not work. Check your access.' : undefined);
}
export async function addFinanceMember(back: string, f: FormData) {
  const email = text(f, 'email', 200).toLowerCase(), company = text(f, 'company_id'), role = text(f, 'role') === 'manager' ? 'manager' : 'officer';
  const supabase = await createClient(), { data: p } = await supabase.from('profiles').select('id').ilike('email', email).maybeSingle();
  if (!p) bad(back, 'team', 'No one with that email has an account yet. Invite them first.');
  const { error } = await supabase.from('finance_members').insert({ user_id: p!.id, company_id: uuid.test(company) ? company : null, role });
  done(back, 'team', error ? undefined : 'Added to the finance team.', error ? (error.code === '23505' ? 'They are already on the finance team there.' : 'Only HQ can change the finance team.') : undefined);
}
export async function removeFinanceMember(back: string, mid: string) {
  const { error } = await (await createClient()).from('finance_members').delete().eq('id', id(mid, back, 'team'));
  done(back, 'team', error ? undefined : 'Removed from the finance team.', error ? 'Only HQ can change the finance team.' : undefined);
}
export async function setCurrency(back: string, f: FormData) {
  const code = text(f, 'currency', 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) bad(back, 'team', 'Use a three letter currency code such as NGN or USD.');
  const { error } = await (await createClient()).from('finance_settings').update({ currency: code }).eq('id', 1);
  done(back, 'team', error ? undefined : 'Currency saved.', error ? 'Only HQ can change the currency.' : undefined);
}
