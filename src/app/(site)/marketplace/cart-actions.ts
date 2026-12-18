'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';
import { initTransaction, paystackReady } from '@/lib/paystack';
import { isUuid, readCart, writeCart } from '@/lib/cart';

const CART = '/marketplace/cart';
const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function addToCart(templateId: string, formData: FormData) {
  const licence = formData.get('licence') === 'extended' ? 'extended' : 'standard';
  if (!isUuid(templateId)) redirect(CART);
  const { data: t } = await (await createClient()).from('templates').select('id, extended_price_cents').eq('id', templateId).eq('status', 'approved').maybeSingle();
  if (!t || (licence === 'extended' && !t.extended_price_cents)) redirect(CART + '?error=gone');
  const lines = (await readCart()).filter((l) => l.t !== t.id);
  if (lines.length >= 10) redirect(CART + '?error=full');
  await writeCart([...lines, { t: t.id, l: licence }]);
  revalidatePath(CART); redirect(CART);
}

export async function removeFromCart(templateId: string) {
  await writeCart((await readCart()).filter((l) => l.t !== templateId));
  revalidatePath(CART); redirect(CART);
}

async function origin() {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (env) return env;
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
}

// Pays for ONE seller's items (a Paystack subaccount charge settles to a single seller). The server rebuilds the order from the database.
export async function checkout(sellerId: string, formData: FormData) {
  const name = String(formData.get('name') ?? '').trim(), mail = String(formData.get('email') ?? '').trim();
  if (name.length < 2 || name.length > 100 || !email.test(mail) || mail.length > 200) redirect(CART + '?error=details');
  if (formData.get('terms') !== 'yes') redirect(CART + '?error=terms');
  if (!isUuid(sellerId)) redirect(CART);
  const supabase = await createClient();
  const cart = await readCart();
  const { data: owned } = await supabase.from('templates').select('id').in('id', cart.map((l) => l.t).concat('00000000-0000-4000-8000-000000000000')).eq('vendor_id', sellerId).eq('status', 'approved');
  const mine = cart.filter((l) => owned?.some((o) => o.id === l.t));
  if (mine.length === 0) redirect(CART);
  const { data: { user } } = await supabase.auth.getUser();
  let admin; try { admin = adminClient(); } catch { redirect(CART + '?error=off'); }
  const { data, error } = await admin.rpc('market_create_order', { p_email: mail, p_name: name, p_buyer: user?.id ?? null, p_items: mine.map((l) => ({ template_id: l.t, licence: l.l })) });
  if (error || !data) redirect(CART + '?error=' + (/not switched on/.test(error?.message ?? '') ? 'off' : /cannot take payments/.test(error?.message ?? '') ? 'seller' : 'gone'));
  const o = data as { order_id: string; reference: string; total_cents: number; platform_cents: number; subaccount: string; token: string };
  await writeCart(cart.filter((l) => !mine.some((m) => m.t === l.t)));
  const back = `${await origin()}/marketplace/order/${o.order_id}?t=${o.token}`;
  if (o.total_cents === 0) { await admin.rpc('market_mark_paid', { p_ref: o.reference, p_amount: 0, p_currency: 'NGN' }); redirect(back); }
  if (!paystackReady()) redirect(CART + '?error=off');
  let url: string;
  try { url = (await initTransaction({ email: mail, amount: o.total_cents, reference: o.reference, subaccount: o.subaccount, platformCents: o.platform_cents, callback: back })).authorization_url; }
  catch { await admin.rpc('market_mark_failed', { p_ref: o.reference }); redirect(CART + '?error=pay'); }
  redirect(url);
}
