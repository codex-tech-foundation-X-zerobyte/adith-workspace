import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES, price } from '@/lib/market';

export const dynamic = 'force-dynamic';
const get = async (id: string) => /^[0-9a-f-]{36}$/i.test(id) ? (await (await createClient()).from('vendors').select('id, display_name, bio, website').eq('id', id).maybeSingle()).data : null;
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> { const v = await get((await params).id); return v ? { title: v.display_name } : {}; }

// Seller profile board: name, bio and the seller's approved templates.
export default async function Seller({ params }: { params: Promise<{ id: string }> }) {
  const v = await get((await params).id);
  if (!v) notFound();
  const { data: items } = await (await createClient()).from('templates').select('slug, title, category, price_cents').eq('vendor_id', v.id).eq('status', 'approved').order('created_at', { ascending: false });
  const ini = v.display_name.split(/\s+/).slice(0, 2).map((w: string) => w[0]?.toUpperCase()).join('');
  return (
    <div className="w">
      <div style={{ padding: '48px 0 0' }}><Link href="/marketplace" className="mut" style={{ fontSize: 14 }}>&larr; Marketplace</Link></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'center', padding: '32px 0 64px' }}>
        <span aria-hidden="true" style={{ width: 96, height: 96, borderRadius: '50%', background: 'var(--bd)', display: 'grid', placeItems: 'center', fontSize: 28 }}>{ini}</span>
        <div style={{ flex: '1 1 360px' }}><h1 className="hd" style={{ fontSize: 'clamp(36px,4.6vw,56px)', lineHeight: 1.05 }}>{v.display_name}</h1>{v.bio && <p className="mut hd" style={{ fontSize: 18, lineHeight: 1.6, margin: '12px 0 0', maxWidth: 600 }}>{v.bio}</p>}</div>
        {v.website && <a className="pb" href={v.website} target="_blank" rel="noopener noreferrer">Visit website</a>}
      </div>
      <div className="mono kick">Templates</div><h2 style={{ fontSize: 'clamp(28px,3.6vw,40px)', margin: '12px 0 32px' }}>More from this seller.</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 16, paddingBottom: 96 }}>
        {(items ?? []).map((t) => <Link key={t.slug} href={`/marketplace/${t.slug}`} className="card rv"><div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="chip mut">{CATEGORIES[t.category]}</span><span className="mono kick">{price(t.price_cents)}</span></div><h3 style={{ fontSize: 21, marginTop: 20 }}>{t.title}</h3></Link>)}
        {(items ?? []).length === 0 && <p className="mut">No templates listed yet.</p>}
      </div>
    </div>
  );
}
