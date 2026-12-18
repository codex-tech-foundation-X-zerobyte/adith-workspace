'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';
import { createSubaccount, paystackReady } from '@/lib/paystack';

const P = '/sell/dashboard/payouts';

// The seller gives their bank details once. They go to Paystack to open a subaccount; we keep only the subaccount code.
export async function savePayout(formData: FormData) {
  const business = String(formData.get('business') ?? '').trim(), bank = String(formData.get('bank') ?? '').trim(), account = String(formData.get('account') ?? '').replace(/\s+/g, '');
  const [code, bankName] = bank.split('|');
  if (business.length < 2 || business.length > 80 || !/^\d{2,6}$/.test(code ?? '') || !/^\d{10}$/.test(account)) redirect(`${P}?error=details`);
  if (!paystackReady()) redirect(`${P}?error=off`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: vendor } = await supabase.from('vendors').select('id, status').eq('user_id', user.id).maybeSingle();
  if (!vendor || vendor.status !== 'approved') redirect(P);
  let sub: string;
  try { sub = (await createSubaccount({ businessName: business, bankCode: code, accountNumber: account })).subaccount_code; } catch { redirect(`${P}?error=bank`); }
  const { error } = await adminClient().rpc('market_set_payout', { p_vendor: vendor.id, p_code: sub, p_bank: (bankName ?? '').slice(0, 80) });
  revalidatePath(P); redirect(`${P}${error ? '?error=1' : '?saved=1'}`);
}
