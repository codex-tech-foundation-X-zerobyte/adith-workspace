import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { STATUS_LABEL, price } from '@/lib/market';
import { when } from '@/lib/names';
import { reviewVendor } from './actions';

const ORDER: Record<string, number> = { pending: 0, approved: 1, suspended: 2, rejected: 3 };

export default async function HqMarketplace({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: vendors }, { data: templates }, { count: inq }] = await Promise.all([
    supabase.from('vendors').select('id, display_name, bio, website, status, created_at').order('created_at', { ascending: false }).limit(200),
    supabase.from('templates').select('id, title, status, price_cents, created_at, vendors(display_name)').order('created_at', { ascending: false }).limit(200),
    supabase.from('template_inquiries').select('*', { count: 'exact', head: true }),
  ]);
  const vs = [...(vendors ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const ts = templates ?? [];
  const queue = ts.filter((t) => t.status === 'submitted');
  const name = (v: unknown) => ((Array.isArray(v) ? v[0] : v) as { display_name: string } | null)?.display_name;
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Marketplace</h1>
      <p className="mut">Approve sellers and review every template and its code before it goes public.</p>
      <div className="stats">
        <div className="stat"><span className="mono mut">Sellers waiting</span><b>{vs.filter((v) => v.status === 'pending').length}</b></div>
        <div className="stat"><span className="mono mut">Templates to review</span><b>{queue.length}</b></div>
        <div className="stat"><span className="mono mut">Live templates</span><b>{ts.filter((t) => t.status === 'approved').length}</b></div>
        <div className="stat"><span className="mono mut">Buyer messages</span><b>{inq ?? 0}</b></div>
      </div>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work.</p>}

      <h2 style={{ fontSize: 22 }}>Templates to review ({queue.length})</h2>
      {queue.length === 0 ? <p className="mut">Nothing is waiting for review.</p> : (
        <table><tbody>{queue.map((t) => (<tr key={t.id}><td><Link href={`/hq/marketplace/templates/${t.id}`} style={{ color: 'var(--ink)' }}>{t.title}</Link></td><td className="mut">{name(t.vendors)}</td><td className="mut">{price(t.price_cents)}</td><td className="mut">{when(t.created_at)}</td></tr>))}</tbody></table>)}

      <h2 style={{ fontSize: 22, marginTop: 40 }}>Sellers</h2>
      {vs.length === 0 ? <p className="mut">No sellers yet.</p> : vs.map((v) => (
        <article key={v.id} className="card" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><b style={{ fontWeight: 500 }}>{v.display_name}</b><span className="tag">{v.status}</span></div>
          {v.bio && <p className="mut" style={{ margin: '8px 0 0' }}>{v.bio}</p>}
          {v.website && <p style={{ margin: '6px 0 0', fontSize: 14 }}><a href={v.website} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>{v.website}</a></p>}
          <form className="row2" style={{ marginTop: 12 }}>
            <div><label htmlFor={`n-${v.id}`} className="mut" style={{ fontSize: 13 }}>Note to the seller (optional)</label><input id={`n-${v.id}`} name="note" maxLength={1000} style={{ marginBottom: 0 }} /></div>
            {v.status !== 'approved' && <button className="btn pri" formAction={reviewVendor.bind(null, v.id, 'approved')}>Approve</button>}
            {v.status === 'pending' && <button className="btn" formAction={reviewVendor.bind(null, v.id, 'rejected')}>Reject</button>}
            {v.status === 'approved' && <button className="btn" formAction={reviewVendor.bind(null, v.id, 'suspended')}>Suspend</button>}
          </form>
        </article>))}

      <h2 style={{ fontSize: 22, marginTop: 40 }}>All templates</h2>
      {ts.length === 0 ? <p className="mut">No templates yet.</p> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Template</th><th>Seller</th><th>Status</th></tr></thead>
          <tbody>{ts.map((t) => (<tr key={t.id}><td><Link href={`/hq/marketplace/templates/${t.id}`} style={{ color: 'var(--ink)' }}>{t.title}</Link></td><td className="mut">{name(t.vendors)}</td><td><span className="tag">{STATUS_LABEL[t.status]}</span></td></tr>))}</tbody></table></div>)}
    </>
  );
}
