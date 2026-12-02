import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES, STATUS_LABEL, price } from '@/lib/market';

const FILTERS: [string, string | null][] = [['All', null], ['Live', 'approved'], ['In review', 'submitted'], ['Changes requested', 'rejected'], ['Draft', 'draft']];
const CHIP: Record<string, string> = { approved: 'var(--ok)', submitted: 'var(--warn)', rejected: 'var(--no)', draft: 'var(--mut)', delisted: 'var(--mut)' };

export default async function Listings({ searchParams }: { searchParams: Promise<{ s?: string; error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from('templates').select('id, title, category, status, price_cents, review_note').order('created_at', { ascending: false });
  const f = FILTERS.find(([, v]) => v === sp.s)?.[1] ?? null;
  if (f) q = q.eq('status', f);
  const { data } = await q;
  const list = data ?? [];
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
        <h1 style={{ fontSize: 46 }}>Listings</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {FILTERS.map(([l, v]) => <Link key={l} href={v ? `/sell/dashboard/listings?s=${v}` : '/sell/dashboard/listings'} className={`cp${(f ?? null) === v ? ' on' : ''}`}>{l}</Link>)}
        </div>
      </div>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work.</p>}
      {list.length === 0 ? (
        <div className="t"><p style={{ margin: 0 }}>{f ? 'No listings with that status.' : 'You have no listings yet.'}</p><p><Link className="btn pri" href="/sell/dashboard/templates/new">Add your first template</Link></p></div>
      ) : (
        <div className="bn">{list.map((t) => (
          <Link key={t.id} href={`/sell/dashboard/templates/${t.id}`} className="t" style={{ gridColumn: 'span 4', padding: 18, display: 'block' }}>
            <div className="th" aria-hidden="true"><i style={{ height: 8, width: '40%', background: 'var(--bd)', borderRadius: 4 }} /><i style={{ background: 'var(--ac)', opacity: 0.85, borderRadius: 10, height: 56 }} /><i style={{ height: 26, background: 'var(--bd)', borderRadius: 8 }} /></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginTop: 16 }}>
              <strong className="disp" style={{ fontSize: 18 }}>{t.title}</strong>
              <span className="chip" style={{ color: CHIP[t.status] }}>{STATUS_LABEL[t.status]}</span>
            </div>
            <div className="mut" style={{ fontSize: 13, marginTop: 6 }}>{CATEGORIES[t.category]} &middot; {price(t.price_cents)}</div>
            {t.status === 'rejected' && t.review_note && <div style={{ fontSize: 13, marginTop: 8, color: 'var(--no)' }}>Team note: {t.review_note}</div>}
          </Link>))}</div>)}
    </>
  );
}
