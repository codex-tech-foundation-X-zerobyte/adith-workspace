import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Markdown from '@/components/Markdown';
import ItemView from '@/components/ItemView';
import { CATEGORIES, price } from '@/lib/market';
import { adminClient } from '@/lib/supabase/admin';
import { sendInquiry } from '../actions';
import { addToCart } from '../cart-actions';

export const dynamic = 'force-dynamic';
const get = async (slug: string) => (await (await createClient()).from('templates')
  .select('id, title, summary, description, category, price_cents, extended_price_cents, demo_url, vendors(id, display_name, bio, website)').eq('slug', slug).eq('status', 'approved').maybeSingle()).data;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await get((await params).slug);
  return t ? { title: t.title, description: t.summary } : {};
}

export default async function Template({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sent?: string; error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const t = await get(slug);
  if (!t) notFound();
  const v = (Array.isArray(t.vendors) ? t.vendors[0] : t.vendors) as { id: string; display_name: string; bio: string | null; website: string | null } | null;
  // Buying opens once HQ switches payments on AND this seller has set up their payout account.
  const { data: st } = await (await createClient()).from('market_settings').select('payments_enabled').maybeSingle();
  let canBuy = false;
  if (st?.payments_enabled && v) { try { canBuy = !!(await adminClient().from('vendor_payouts').select('vendor_id').eq('vendor_id', v.id).maybeSingle()).data; } catch { canBuy = false; } }
  const ini = (v?.display_name ?? 'A').split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  const specs: [string, string][] = [['Category', CATEGORIES[t.category]], ['Price', price(t.price_cents)], ['Sold by', v?.display_name ?? 'ADITH']];
  const overview = (
    <div style={{ display: 'grid', gap: 18, fontSize: 17, lineHeight: 1.7 }} className="mut">
      {t.description ? <div className="art"><Markdown source={t.description} /></div> : <p style={{ margin: 0 }}>{t.summary}</p>}
      <div style={{ border: '1px solid var(--bd)', borderRadius: 14, overflow: 'hidden', color: 'var(--ink)', fontSize: 15 }}>
        {specs.map(([k, val]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 20px', borderTop: '1px solid var(--bd)' }}><span className="mut">{k}</span><span>{val}</span></div>)}
      </div>
    </div>);
  return (
    <div className="w">
      <div className="mut" style={{ padding: '48px 0 0', display: 'flex', gap: 10, fontSize: 14, flexWrap: 'wrap' }}><Link href="/marketplace">Marketplace</Link><span>/</span><span>{CATEGORIES[t.category]}</span><span>/</span><span style={{ color: 'var(--ink)' }}>{t.title}</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 48, padding: '36px 0 90px', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 680px', minWidth: 0 }}>
          <div className="hd"><span className="chip mut">{CATEGORIES[t.category]}</span><h1 style={{ fontSize: 'clamp(36px,4.6vw,58px)', lineHeight: 1.05, marginTop: 18 }}>{t.title}</h1><p className="mut" style={{ fontSize: 18, lineHeight: 1.6, margin: '14px 0 0', maxWidth: 640 }}>{t.summary}</p></div>
          <ItemView demo={t.demo_url} overview={overview} />
        </div>
        <div className="card cpg" style={{ flex: '0 1 380px', position: 'sticky', top: 24 }}>
          <div className="mono kick">Price</div>
          <div style={{ fontSize: 38, letterSpacing: '-.03em', margin: '8px 0 22px' }}>{price(t.price_cents)}</div>
          {canBuy ? (
            <form action={addToCart.bind(null, t.id)} style={{ display: 'grid', gap: 12, marginBottom: 22 }}>
              <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 8 }}>
                <legend className="mono mut" style={{ marginBottom: 6 }}>Licence</legend>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', border: '1px solid var(--bd)', borderRadius: 12, padding: '12px 14px', cursor: 'pointer' }}><input type="radio" name="licence" value="standard" defaultChecked style={{ width: 18, height: 18, flex: 'none', padding: 0, margin: 0 }} /><span style={{ flex: 1 }}>Standard<span className="mut" style={{ display: 'block', fontSize: 12 }}>One finished project</span></span><span>{price(t.price_cents)}</span></label>
                {t.extended_price_cents && <label style={{ display: 'flex', gap: 10, alignItems: 'center', border: '1px solid var(--bd)', borderRadius: 12, padding: '12px 14px', cursor: 'pointer' }}><input type="radio" name="licence" value="extended" style={{ width: 18, height: 18, flex: 'none', padding: 0, margin: 0 }} /><span style={{ flex: 1 }}>Extended<span className="mut" style={{ display: 'block', fontSize: 12 }}>Up to five projects, may charge your users</span></span><span>{price(t.extended_price_cents)}</span></label>}
              </fieldset>
              <button className="pb pri" style={{ height: 48 }} type="submit">{t.price_cents === 0 && !t.extended_price_cents ? 'Get it free' : 'Add to cart'}</button>
              <Link href="/marketplace/licences" className="mut" style={{ fontSize: 13, textDecoration: 'underline' }}>Compare licences</Link>
            </form>) : <p className="mut" style={{ fontSize: 13, margin: '-8px 0 22px' }}>Buying opens soon. In the meantime you can message the seller below.</p>}
          {v && <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingBottom: 22, borderBottom: '1px solid var(--bd)' }}><span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--bd)', display: 'grid', placeItems: 'center', fontSize: 13 }} className="mut">{ini}</span><div style={{ fontSize: 14 }}><div className="mut">Sold by</div><Link href={`/marketplace/seller/${v.id}`} style={{ color: 'var(--ac)' }}>{v.display_name}</Link></div></div>}
          <div style={{ paddingTop: 22 }}>
            <div className="mono kick" style={{ marginBottom: 12 }}>Ask the seller</div>
            {sp.sent ? <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Thank you. Your message has been sent to the seller.</p> : (
              <form action={sendInquiry.bind(null, slug)} style={{ display: 'grid', gap: 12 }}>
                {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0, fontSize: 14 }}>Please check your name and email and try again.</p>}
                <label className="lb">Your name<input className="in" name="name" required minLength={2} maxLength={100} autoComplete="name" /></label>
                <label className="lb">Your email<input className="in" name="email" type="email" required maxLength={200} autoComplete="email" /></label>
                <label className="lb">Message (optional)<textarea className="in" name="message" rows={3} maxLength={2000} style={{ height: 84, padding: '10px 14px', resize: 'none' }} /></label>
                <div aria-hidden="true" style={{ position: 'absolute', left: -9999 }}><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
                <button className="pb pri" style={{ height: 48 }} type="submit">Send message</button>
              </form>)}
          </div>
        </div>
      </div>
    </div>
  );
}
