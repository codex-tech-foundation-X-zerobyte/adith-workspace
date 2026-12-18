import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { readCart } from '@/lib/cart';
import { CATEGORIES, LICENCES, price } from '@/lib/market';
import { checkout, removeFromCart } from '../cart-actions';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };
export const dynamic = 'force-dynamic';
const ERR: Record<string, string> = {
  details: 'Check your name and email and try again.', terms: 'Please accept the marketplace terms and licences to continue.',
  off: 'Payments are not switched on yet. Please try again later.', seller: 'This seller cannot take payments yet. Message them from the template page.',
  gone: 'One of the templates is no longer available, or its licence changed. Review your cart and try again.', pay: 'The payment provider could not start the payment. Nothing was charged. Please try again.',
  full: 'A cart holds up to 10 templates.',
};
type Row = { id: string; title: string; category: string; price_cents: number; extended_price_cents: number | null; vendor_id: string; vendors: { display_name: string } | { display_name: string }[] | null };

// Checkout from the design: your templates grouped by seller (each seller is paid separately), then your details, terms and Pay.
export default async function Cart({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const lines = await readCart();
  const [{ data }, { data: st }, { data: { user } }] = await Promise.all([
    lines.length ? supabase.from('templates').select('id, title, category, price_cents, extended_price_cents, vendor_id, vendors(display_name)').in('id', lines.map((l) => l.t)).eq('status', 'approved') : Promise.resolve({ data: [] as Row[] }),
    supabase.from('market_settings').select('tax_percent, payments_enabled').maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const rows = ((data ?? []) as Row[]).map((r) => { const l = lines.find((x) => x.t === r.id)!; const unit = l.l === 'extended' && r.extended_price_cents ? r.extended_price_cents : r.price_cents; return { ...r, licence: r.extended_price_cents || l.l === 'standard' ? l.l : 'standard', unit, seller: (Array.isArray(r.vendors) ? r.vendors[0] : r.vendors)?.display_name ?? 'Seller' }; });
  const sellers = [...new Set(rows.map((r) => r.vendor_id))];
  const tax = Number(st?.tax_percent ?? 0);
  return (
    <div className="w">
      <div style={{ padding: '56px 0 90px', display: 'grid', gap: 22, maxWidth: 820 }}>
        <div className="hd"><span className="mono kick">Marketplace</span><h1 style={{ fontSize: 'clamp(34px,4.4vw,54px)', marginTop: 14 }}>Checkout</h1></div>
        {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>{ERR[sp.error] ?? 'Something went wrong. Please try again.'}</p>}
        {st && !st.payments_enabled && <p className="mut" style={{ margin: 0 }}>Payments are not switched on yet, so checkout is paused.</p>}
        {rows.length === 0 && <div className="card"><p style={{ margin: '0 0 16px' }}>Your cart is empty.</p><Link href="/marketplace" className="pb pri">Browse templates</Link></div>}
        {sellers.map((sid) => {
          const mine = rows.filter((r) => r.vendor_id === sid);
          const sub = mine.reduce((n, r) => n + r.unit, 0), tx = Math.round(sub * tax / 100);
          return (
            <section key={sid} className="card" aria-label={`Items from ${mine[0].seller}`}>
              <div className="mono mut" style={{ marginBottom: 14 }}>Sold by {mine[0].seller}</div>
              {mine.map((r) => (
                <div key={r.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: '1px solid var(--bd)', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}><div>{r.title}</div><div className="mut" style={{ fontSize: 13 }}>{CATEGORIES[r.category]} · {LICENCES[r.licence]} licence</div></div>
                  <span style={{ fontSize: 17 }}>{price(r.unit)}</span>
                  <form action={removeFromCart.bind(null, r.id)}><button className="pb" style={{ height: 34 }} type="submit" aria-label={`Remove ${r.title}`}>Remove</button></form>
                </div>))}
              <form action={checkout.bind(null, sid)} style={{ display: 'grid', gap: 14, marginTop: 18, borderTop: '1px solid var(--bd)', paddingTop: 18 }}>
                <label className="lb">Email for receipt and downloads<input className="in" name="email" type="email" required maxLength={200} autoComplete="email" defaultValue={user?.email ?? ''} /></label>
                <label className="lb">Name on invoice<input className="in" name="name" required minLength={2} maxLength={100} autoComplete="name" /></label>
                <div style={{ display: 'grid', gap: 8, fontSize: 15 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="mut">Subtotal</span><span>{price(sub)}</span></div>
                  {tax > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="mut">Tax ({tax}%)</span><span>{price(tx)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 19 }}><span>Total</span><span>{price(sub + tx)}</span></div>
                </div>
                <label className="mut" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13 }}><input type="checkbox" name="terms" value="yes" required style={{ width: 18, height: 18, flex: 'none', padding: 0, margin: '2px 0 0' }} /><span>I accept the marketplace terms and the <Link href="/marketplace/licences" target="_blank" style={{ textDecoration: 'underline' }}>licence</Link> of each template.</span></label>
                <button className="pb pri" style={{ height: 48 }} type="submit" disabled={!st?.payments_enabled}>{sub + tx === 0 ? 'Get it free' : `Pay ${price(sub + tx)}`}</button>
                <p className="mut" style={{ fontSize: 12, margin: 0 }}>{sub + tx === 0 ? 'No payment needed.' : 'You will pay on a secure page run by our payment provider. We never see your card details.'}</p>
              </form>
            </section>);
        })}
        {sellers.length > 1 && <p className="mut" style={{ fontSize: 13, margin: 0 }}>Each seller is paid separately, so you check out once per seller.</p>}
      </div>
    </div>);
}
