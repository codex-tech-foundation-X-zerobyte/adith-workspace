'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseAmount } from '@/lib/financeData';
const uuid = /^[0-9a-f-]{36}$/i, BACK = /^\/(hq|c\/[a-z0-9-]+)\/operations$/;
function done(back: string, tab: string, ok?: string, err?: string): never {
  if (!BACK.test(back)) redirect('/login');
  revalidatePath(back);
  const q = new URLSearchParams({ tab }); if (ok) q.set('ok', ok); if (err) q.set('err', err.slice(0, 220));
  redirect(`${back}?${q}`);
}
const text = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? '').trim().slice(0, max);
async function userId() { const { data } = await (await createClient()).auth.getUser(); return data.user?.id ?? null; }

export async function createBatch(back: string, companyId: string, f: FormData) {
  const { error } = await (await createClient()).from('payroll_batches').insert({ company_id: companyId, title: text(f, 'title', 120), period_label: text(f, 'period_label', 40), created_by: await userId() });
  done(back, 'payroll', error ? undefined : 'Payroll batch created.', error?.message);
}
export async function addPayrollItem(back: string, f: FormData) {
  const amount = parseAmount(f.get('amount')); if (!amount) done(back, 'payroll', undefined, 'Enter a positive amount.');
  const { error } = await (await createClient()).from('payroll_items').insert({ batch_id: text(f, 'batch_id'), recipient_name: text(f, 'recipient_name', 120), amount, note: text(f, 'note', 300) });
  done(back, 'payroll', error ? undefined : 'Recipient added.', error?.message);
}
export async function batchStatus(back: string, id: string, status: string) {
  const patch: Record<string, unknown> = { status };
  if (status === 'authorised') { patch.authorised_by = await userId(); patch.authorised_at = new Date().toISOString(); }
  if (status === 'paid') patch.paid_at = new Date().toISOString();
  const { error } = await (await createClient()).from('payroll_batches').update(patch).eq('id', id);
  done(back, 'payroll', error ? undefined : `Batch ${status}.`, error?.message);
}
export async function itemPaid(back: string, id: string, f: FormData) {
  const { error } = await (await createClient()).from('payroll_items').update({ status: 'paid', payment_ref: text(f, 'payment_ref', 80) || null }).eq('id', id);
  done(back, 'payroll', error ? undefined : 'Payment recorded.', error?.message);
}
export async function createTicket(back: string, companyId: string, f: FormData) {
  const { error } = await (await createClient()).from('support_tickets').insert({ company_id: companyId, title: text(f, 'title', 160), details: text(f, 'details', 4000), requester_name: text(f, 'requester_name', 120), requester_contact: text(f, 'requester_contact', 160), priority: text(f, 'priority', 20) || 'normal', created_by: await userId() });
  done(back, 'support', error ? undefined : 'Ticket opened.', error?.message);
}
export async function ticketStatus(back: string, id: string, status: string) {
  const { error } = await (await createClient()).from('support_tickets').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  done(back, 'support', error ? undefined : `Ticket ${status.replace('_', ' ')}.`, error?.message);
}
export async function addCallback(back: string, f: FormData) {
  const { error } = await (await createClient()).from('support_callbacks').insert({ ticket_id: text(f, 'ticket_id'), note: text(f, 'note', 1000), due_at: text(f, 'due_at') || null, created_by: await userId() });
  done(back, 'support', error ? undefined : 'Callback noted.', error?.message);
}
export async function callbackDone(back: string, id: string) {
  const { error } = await (await createClient()).from('support_callbacks').update({ done_at: new Date().toISOString() }).eq('id', id);
  done(back, 'support', error ? undefined : 'Callback done.', error?.message);
}
export async function trashRestore(back: string, id: string) {
  const { error } = await (await createClient()).from('trash_items').update({ restored_at: new Date().toISOString(), restored_by: await userId() }).eq('id', id);
  done(back, 'trash', error ? undefined : 'Marked restored. Re-create the record from its snapshot below if needed.', error?.message);
}
export async function trashPurge(back: string, id: string) {
  const { error } = await (await createClient()).from('trash_items').delete().eq('id', id);
  done(back, 'trash', error ? undefined : 'Permanently removed from trash.', error?.message);
}
