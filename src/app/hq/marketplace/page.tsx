import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES, STATUS_LABEL, price } from '@/lib/market';
import { when } from '@/lib/names';
import { PageHead, StatRow, initials } from '@/components/ws/Bits';
import { reviewVendor, reviewTemplate, saveMarketSettings, markRefunded } from './actions';

const ORDER: Record<string, number> = { pending: 0, approved: 1, suspended: 2, rejected: 3 };
const VCOLOR: Record<string, string> = { pending: 'var(--warn)', approved: 'var(--ac)', suspended: 'var(--no)', rejected: 'var(--no)' };
const VLABEL: Record<string, string> = { pending: 'Waiting', approved: 'Active', suspended: 'Suspended', rejected: 'Declined' };
const TCOLOR: Record<string, string> = { approved: 'var(--ac)', submitted: 'var(--warn)', rejected: 'var(--no)', delisted: 'var(--no)', draft: 'var(--mut)' };
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);

// HQ Marketplace (design view 25): stat cards, listing review queue, sellers and listing overview.
// The design's sales chart, seller payouts and disputes need payments and a disputes table, which do not exist yet,
// so those three are not drawn (nothing is invented); listing and seller standing take their place from real rows.
export default async function HqMarketplace({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: vendors }, { data: templates }, { count: inq }, { data: cfg }, { data: orders }] = await Promise.all([
    supabase.from('vendors').select('id, display_name, bio, website, status, created_at').order('created_at', { ascending: false }).limit(200),
    supabase.from('templates').select('id, title, category, status, price_cents, demo_url, code_path, created_at, vendor_id, vendors(display_name)').order('created_at', { ascending: false }).limit(300),
    supabase.from('template_inquiries').select('*', { count: 'exact', head: true }),
    supabase.from('market_settings').select('fee_percent, tax_percent, payments_enabled').maybeSingle(),
    supabase.from('market_orders').select('id, buyer_name, buyer_email, status, total_cents, fee_cents, tax_cents, vendor_cents, created_at, vendors(display_name)').order('created_at', { ascending: false }).limit(100),
  ]);
  const paid = (orders ?? []).filter((o) => o.status === 'paid');
  const sum = (k: 'total_cents' | 'fee_cents' | 'tax_cents' | 'vendor_cents') => paid.reduce((n, o) => n + Number(o[k]), 0);
  const vs = [...(vendors ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const ts = templates ?? [];
  const queue = ts.filter((t) => t.status === 'submitted');
  const live = ts.filter((t) => t.status === 'approved');
  const perSeller = new Map<string, number>();
  for (const t of ts) if (t.status === 'approved') perSeller.set(t.vendor_id, (perSeller.get(t.vendor_id) ?? 0) + 1);
  const byStatus = (['approved', 'submitted', 'rejected', 'draft', 'delisted'] as const).map((s) => ({ s, n: ts.filter((t) => t.status === s).length }));
  const maxT = Math.max(...byStatus.map((x) => x.n), 1);
  const sellerCounts = (['approved', 'pending', 'suspended', 'rejected'] as const).map((s) => ({ s, n: vs.filter((v) => v.status === s).length }));
  const maxS = Math.max(...sellerCounts.map((x) => x.n), 1);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Marketplace" sub="Monitoring sellers and listings. Sellers use their own separate dashboard." right={<Link className="pb" href="/sell/dashboard">Open seller dashboard</Link>} />
      <StatRow stats={[
        { label: 'Active sellers', value: sellerCounts[0].n },
        { label: 'Live listings', value: live.length },
        { label: 'Pending reviews', value: queue.length, color: 'var(--warn)' },
        { label: 'Buyer messages', value: inq ?? 0 },
      ]} />
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work. The item may have changed status; reload and try again.</p>}

      <div className="g2 stg">
        <div className="gl cd"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ fontSize: 19 }}>Listings</h3><span className="mut" style={{ fontSize: 13 }}>{ts.length} in total</span></div>
          <div style={{ display: 'grid', gap: 20, marginTop: 22 }}>
            {byStatus.map((x) => <div key={x.s}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}><span>{STATUS_LABEL[x.s]}</span><span className="mut">{x.n}</span></div>
              <div className="trk"><div className="bar" style={{ width: `${Math.max(2, Math.round((x.n / maxT) * 100))}%`, background: 'var(--ac)' }} /></div></div>)}</div>
          <p className="mut" style={{ fontSize: 12, margin: '18px 0 0' }}>{paid.length} paid order{paid.length === 1 ? '' : 's'} · {price(sum('total_cents'))} taken · our fee {price(sum('fee_cents'))}.</p></div>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Sellers</h3>
          <div style={{ display: 'grid', gap: 20, marginTop: 22 }}>
            {sellerCounts.map((x) => <div key={x.s}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}><span>{VLABEL[x.s]}</span><span className="mut">{x.n}</span></div>
              <div className="trk"><div className="bar" style={{ width: `${Math.max(2, Math.round((x.n / maxS) * 100))}%`, background: VCOLOR[x.s] }} /></div></div>)}</div></div>
      </div>

      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 22px 4px' }}><h3 style={{ fontSize: 19 }}>Payments</h3>
          <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>{cfg?.payments_enabled ? 'Payments are on. Buyers can check out from sellers who have set up payouts.' : 'Payments are off. Nobody can buy until you switch them on.'} Prices are in Naira. Payments need PAYSTACK_SECRET_KEY on the server.</p></div>
        <form action={saveMarketSettings} style={{ display: 'flex', gap: 14, alignItems: 'end', padding: '14px 22px 18px', flexWrap: 'wrap' }}>
          <label className="lb">Our fee (% of price)<input className="in" name="fee" type="number" min={0} max={50} step="0.5" defaultValue={cfg?.fee_percent ?? 15} style={{ width: 130 }} /></label>
          <label className="lb">Tax added at checkout (%)<input className="in" name="tax" type="number" min={0} max={30} step="0.5" defaultValue={cfg?.tax_percent ?? 0} style={{ width: 150 }} /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', height: 44 }}><input type="checkbox" name="enabled" defaultChecked={!!cfg?.payments_enabled} style={{ width: 18, height: 18, flex: 'none', padding: 0, margin: 0 }} />Payments on</label>
          <button className="pb pri" style={{ height: 44 }} type="submit">Save</button>
          <span className="mut" style={{ fontSize: 12, flexBasis: '100%' }}>Changes apply to new orders only. Tax collected stays with us; add it only if you are registered to charge it.</span>
        </form>
        <div className="tr mono mut mkh" style={{ borderTop: '1px solid var(--gb)', fontSize: 11, gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,.8fr) minmax(0,.8fr)' }}><span>Buyer</span><span>Seller</span><span>Total</span><span>Our share</span><span>Status</span></div>
        {(orders ?? []).length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0, padding: '12px 22px 18px' }}>No orders yet.</p>}
        {(orders ?? []).slice(0, 20).map((o) => (
          <form key={o.id} className="tr" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,.8fr) minmax(0,.8fr)' }}>
            <span style={{ minWidth: 0 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.buyer_name}</span><span className="mut" style={{ fontSize: 12 }}>{o.buyer_email} · {when(o.created_at)}</span></span>
            <span className="hm mut">{one(o.vendors)?.display_name}</span><span>{price(Number(o.total_cents))}</span><span className="hm mut">{price(Number(o.fee_cents) + Number(o.tax_cents))}</span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', color: o.status === 'paid' ? 'var(--ac)' : o.status === 'pending' ? 'var(--warn)' : 'var(--no)' }}>{o.status === 'paid' ? 'Paid' : o.status === 'pending' ? 'Waiting' : o.status === 'refunded' ? 'Refunded' : 'Failed'}
              {o.status === 'paid' && <button className="pb" style={{ height: 28, padding: '0 10px', fontSize: 11 }} formAction={markRefunded.bind(null, o.id)}>Mark refunded</button>}</span>
          </form>))}
      </div>

      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 22px' }}><h3 style={{ fontSize: 19 }}>Listing review queue</h3><span className="chip" style={{ color: 'var(--warn)' }}>{queue.length} waiting</span></div>
        {queue.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0, padding: '0 22px 18px' }}>Nothing is waiting for review.</p>}
        {queue.map((t) => (
          <form key={t.id} style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '16px 22px', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}><Link href={`/hq/marketplace/templates/${t.id}`} style={{ fontSize: 16, color: 'var(--ink)' }}>{t.title}</Link>
              <div className="mut" style={{ fontSize: 12, marginTop: 3 }}>by {one(t.vendors)?.display_name ?? 'unknown'} &middot; {when(t.created_at)} &middot; {price(t.price_cents)}</div></div>
            <span className="chip mut">{CATEGORIES[t.category] ?? t.category}</span>
            <span className="mut" style={{ fontSize: 12 }}>Code {t.code_path ? '\u2713' : 'missing'} &nbsp;Preview {t.demo_url ? '\u2713' : 'none'}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <label htmlFor={`q-${t.id}`} className="sr">Note to the seller</label>
              <input id={`q-${t.id}`} name="note" maxLength={1000} placeholder="Note to seller (optional)" style={{ margin: 0, height: 34, width: 210 }} />
              <button className="pb pri" style={{ height: 34 }} formAction={reviewTemplate.bind(null, t.id, 'approved')}>Approve</button>
              <button className="pb" style={{ height: 34 }} formAction={reviewTemplate.bind(null, t.id, 'rejected')}>Request changes</button>
              <Link className="pb" style={{ height: 34 }} href={`/hq/marketplace/templates/${t.id}`}>Review code</Link>
            </div>
          </form>))}
      </div>

      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div className="mono mut" style={{ padding: '16px 22px 8px' }}>Sellers</div>
        <div className="tr mkh mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,.7fr) minmax(0,.8fr) minmax(0,1.6fr)' }}><span>Seller</span><span className="hm">Live listings</span><span>Status</span><span /></div>
        {vs.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0, padding: '8px 22px 18px' }}>No sellers yet. Applications arrive from the public Sell page.</p>}
        {vs.map((v) => (
          <form key={v.id} className="tr" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,.7fr) minmax(0,.8fr) minmax(0,1.6fr)' }}>
            <span style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}><span className="av">{initials(v.display_name)}</span>
              <span style={{ minWidth: 0 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.display_name}</span>
                {v.website && <a href={v.website} target="_blank" rel="noopener noreferrer" className="mut" style={{ fontSize: 12 }}>{v.website.replace(/^https:\/\//, '')}</a>}</span></span>
            <span className="hm mut">{perSeller.get(v.id) ?? 0}</span>
            <span style={{ color: VCOLOR[v.status] }}>{VLABEL[v.status]}</span>
            <span style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {v.status === 'pending' && <><button className="pb pri" style={{ height: 32, padding: '0 12px', fontSize: 12 }} formAction={reviewVendor.bind(null, v.id, 'approved')}>Approve</button>
                <button className="pb" style={{ height: 32, padding: '0 12px', fontSize: 12 }} formAction={reviewVendor.bind(null, v.id, 'rejected')}>Decline</button></>}
              {v.status === 'approved' && <button className="pb" style={{ height: 32, padding: '0 12px', fontSize: 12 }} formAction={reviewVendor.bind(null, v.id, 'suspended')}>Suspend</button>}
              {(v.status === 'suspended' || v.status === 'rejected') && <button className="pb" style={{ height: 32, padding: '0 12px', fontSize: 12 }} formAction={reviewVendor.bind(null, v.id, 'approved')}>{v.status === 'suspended' ? 'Reinstate' : 'Approve'}</button>}
            </span>
          </form>))}
      </div>

      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div className="mono mut" style={{ padding: '16px 22px 8px' }}>All listings</div>
        <div className="tr mkh mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: 'minmax(0,2fr) minmax(0,1.2fr) minmax(0,.8fr) minmax(0,.9fr)' }}><span>Template</span><span className="hm">Seller</span><span className="hm">Price</span><span>Status</span></div>
        {ts.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0, padding: '8px 22px 18px' }}>No templates yet.</p>}
        {ts.map((t) => (
          <div key={t.id} className="tr" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1.2fr) minmax(0,.8fr) minmax(0,.9fr)' }}>
            <Link href={`/hq/marketplace/templates/${t.id}`} style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</Link>
            <span className="hm mut">{one(t.vendors)?.display_name}</span><span className="hm mut">{price(t.price_cents)}</span>
            <span style={{ color: TCOLOR[t.status] }}>{STATUS_LABEL[t.status]}</span>
          </div>))}
      </div>
    </div>
  );
}
