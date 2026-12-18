import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminClient } from '@/lib/supabase/admin';
import { paystackReady, verifyTransaction } from '@/lib/paystack';
import { LICENCES, price } from '@/lib/market';
import AutoRefresh from '@/components/AutoRefresh';

export const metadata: Metadata = { title: 'Your order', robots: { index: false } };
export const dynamic = 'force-dynamic';
type Item = { id: string; title: string; licence: string; unit_cents: number; licence_code: string | null; has_file: boolean };
type Order = { id: string; status: string; reference: string; total_cents: number; currency: string; seller: string; buyer_name: string; items: Item[] };

// The page Paystack sends the buyer back to. It asks Paystack itself whether the payment went through (the webhook may be a moment behind).
export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  if (!t || !/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f]{64}$/.test(t)) notFound();
  let admin; try { admin = adminClient(); } catch { notFound(); }
  let { data } = await admin.rpc('market_order_public', { p_order: id, p_token: t });
  let o = data as Order | null;
  if (!o) notFound();
  if (o.status === 'pending' && paystackReady()) {
    try {
      const v = await verifyTransaction(o.reference);
      if (v.status === 'success') await admin.rpc('market_mark_paid', { p_ref: o.reference, p_amount: v.amount, p_currency: v.currency });
      else if (v.status === 'failed' || v.status === 'abandoned') await admin.rpc('market_mark_failed', { p_ref: o.reference });
      ({ data } = await admin.rpc('market_order_public', { p_order: id, p_token: t })); o = (data as Order | null) ?? o;
    } catch { /* Paystack not reachable: show the pending state and try again */ }
  }
  return (
    <div className="w">
      <div style={{ padding: '56px 0 90px', maxWidth: 760, display: 'grid', gap: 20 }}>
        {o.status === 'paid' && <>
          <div className="hd"><span className="mono kick">Order {o.reference}</span><h1 style={{ fontSize: 'clamp(34px,4.4vw,54px)', marginTop: 14 }}>Thank you for your order</h1>
            <p className="mut" style={{ fontSize: 17, margin: '14px 0 0' }}>Your files are ready to download below. Keep this page&apos;s address: it is your receipt and your download link.</p></div>
          <div className="card" style={{ display: 'grid' }}>
            {o.items.map((i) => (
              <div key={i.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: '1px solid var(--bd)', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 240px', minWidth: 0 }}><div>{i.title}</div><div className="mut" style={{ fontSize: 13 }}>{LICENCES[i.licence]} licence · from {o.seller}</div>{i.licence_code && <div className="mono mut" style={{ marginTop: 6 }}>Licence {i.licence_code}</div>}</div>
                {i.has_file ? <a className="pb pri" href={`/api/market/download/${i.id}?t=${t}`}>Download</a> : <span className="mut" style={{ fontSize: 13 }}>No file yet. Ask {o.seller}.</span>}
              </div>))}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 14, borderTop: '1px solid var(--bd)', fontSize: 17 }}><span>Total paid</span><span>{price(o.total_cents)}</span></div>
          </div>
          <p className="mut" style={{ fontSize: 13, margin: 0 }}>The licence code proves your purchase. Each template is licensed to you by its seller under the <Link href="/marketplace/licences" style={{ textDecoration: 'underline' }}>marketplace licences</Link>.</p></>}
        {o.status === 'pending' && <div className="card"><AutoRefresh seconds={4} /><h1 style={{ fontSize: 30 }}>Confirming your payment…</h1><p className="mut" style={{ marginBottom: 0 }}>This page updates by itself. If you already paid, it only takes a moment. If you closed the payment page without paying, nothing was charged. <Link href="/marketplace/cart" style={{ textDecoration: 'underline' }}>Back to checkout</Link></p></div>}
        {o.status === 'failed' && <div className="card"><h1 style={{ fontSize: 30 }}>The payment did not go through</h1><p className="mut">Nothing was charged. You can try again.</p><Link href="/marketplace" className="pb pri">Back to the marketplace</Link></div>}
        {o.status === 'refunded' && <div className="card"><h1 style={{ fontSize: 30 }}>This order was refunded</h1><p className="mut" style={{ marginBottom: 0 }}>Downloads for it are switched off.</p></div>}
      </div>
    </div>);
}
