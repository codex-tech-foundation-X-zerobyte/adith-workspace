'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f-]{36}$/i;
const note = (f: FormData) => String(f.get('note') ?? '').trim().slice(0, 1000);
const done = (to: string, ok: boolean) => { revalidatePath('/hq/marketplace'); revalidatePath('/marketplace'); redirect(ok ? to : `${to}${to.includes('?') ? '&' : '?'}error=1`); };

export async function reviewVendor(id: string, status: 'approved' | 'rejected' | 'suspended', formData: FormData) {
  if (!uuid.test(id)) done('/hq/marketplace', false);
  const { error } = await (await createClient()).rpc('review_vendor', { p_id: id, p_status: status, p_note: note(formData) });
  done('/hq/marketplace', !error);
}

export async function reviewTemplate(id: string, status: 'approved' | 'rejected' | 'delisted', formData: FormData) {
  if (!uuid.test(id)) done('/hq/marketplace', false);
  const { error } = await (await createClient()).rpc('review_template', { p_id: id, p_status: status, p_note: note(formData) });
  done(error ? `/hq/marketplace/templates/${id}` : '/hq/marketplace', !error);
}

// Payment settings. Payments stay off until HQ switches them on here.
export async function saveMarketSettings(formData: FormData) {
  const fee = Number(formData.get('fee')), tax = Number(formData.get('tax'));
  if (!Number.isFinite(fee) || !Number.isFinite(tax)) done('/hq/marketplace', false);
  const { error } = await (await createClient()).rpc('market_set_settings', { p_fee: fee, p_tax: tax, p_enabled: formData.get('enabled') === 'on' });
  done('/hq/marketplace', !error);
}

// Refunds are paid back from the Paystack dashboard first; this only switches the buyer's downloads off.
export async function markRefunded(id: string) {
  if (!uuid.test(id)) done('/hq/marketplace', false);
  const { error } = await (await createClient()).rpc('market_mark_refunded', { p_order: id });
  done('/hq/marketplace', !error);
}
