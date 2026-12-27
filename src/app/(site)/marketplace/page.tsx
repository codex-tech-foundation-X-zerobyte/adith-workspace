import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { publicClient as createClient } from '@/lib/supabase/server';
import { price } from '@/lib/market';
import MarketBoard, { type Item } from '@/components/MarketBoard';

export const metadata = pageMetadata('ADITH Marketplace — Reviewed Templates & Digital Products', 'Buy reviewed templates and digital products from checked sellers on the ADITH marketplace, with clear Standard and Extended licences.', '/marketplace');
export const revalidate = 120;
const WHY = [
  { n: '01', t: 'Reviewed sellers', p: 'Every seller is checked by our team before they can list.' },
  { n: '02', t: 'Reviewed listings', p: 'Each template is checked before it goes live.' },
  { n: '03', t: 'Direct questions', p: 'Ask the seller about a template before you decide.' },
];

// Marketplace board: header, search and categories, featured template and grid, why buy here, and the sell call to action.
export default async function Marketplace() {
  const supabase = createClient();
  const { data } = await supabase.from('templates').select('slug, title, category, price_cents, vendors(display_name)').eq('status', 'approved').order('created_at', { ascending: false }).limit(60);
  const vendor = (v: unknown) => ((Array.isArray(v) ? v[0] : v) as { display_name: string } | null)?.display_name ?? 'ADITH';
  const items: Item[] = (data ?? []).map((t) => ({ slug: t.slug, title: t.title, category: t.category, price: price(t.price_cents), seller: vendor(t.vendors) }));
  return (
    <>
      <div className="w"><MarketBoard items={items} /></div>
      <div className="sec0 band"><div className="w"><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16 }}>
        {WHY.map((x) => <div key={x.n} className="rv"><span className="mono kick">{x.n}</span><h3 style={{ fontSize: 21, marginTop: 14 }}>{x.t}</h3><p className="mut" style={{ fontSize: 14, lineHeight: 1.55, margin: '8px 0 0' }}>{x.p}</p></div>)}
      </div></div></div>
      <div className="sec0"><div className="w"><div className="rv card" style={{ padding: '60px 32px', textAlign: 'center', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(30px,4vw,46px)', lineHeight: 1.1 }}>Built something good? Sell it here.</h2>
        <p className="mut" style={{ fontSize: 18, margin: '14px auto 28px', maxWidth: 480 }}>List your website or app template and reach buyers across the group.</p>
        <Link className="pb pri" style={{ height: 46, padding: '0 28px' }} href="/sell">Become a seller</Link>
      </div></div></div>
    </>
  );
}
