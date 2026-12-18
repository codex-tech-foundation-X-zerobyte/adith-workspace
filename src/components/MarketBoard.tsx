'use client';
import { useState } from 'react';
import Link from 'next/link';

export type Item = { slug: string; title: string; category: string; price: string; seller: string };
const PILLS: [string, string | null][] = [['All', null], ['Websites', 'website'], ['Mobile apps', 'app'], ['Dashboards', 'dashboard'], ['Landing pages', 'landing'], ['UI kits', 'kit']];
const LAB: Record<string, string> = { website: 'Website', app: 'Mobile app', dashboard: 'Dashboard', landing: 'Landing page', kit: 'UI kit', component: 'Component', other: 'Other' };
const ACC = ['var(--ca)', 'var(--cb)', 'var(--cc)', 'var(--ac)'];
const bar = (w: string, bg: string, h = 10, r = 4, o?: number) => <i style={{ height: h, width: w, background: bg, borderRadius: r, opacity: o, display: 'block' }} />;

// The small drawing on each card: website, app, dashboard, landing page or UI kit.
function Thumb({ kind, a }: { kind: string; a: string }) {
  if (kind === 'website' || kind === 'other') return <div style={{ display: 'grid', gap: 8, height: '100%' }}>{bar('42%', 'var(--bd2)', 8)}<i style={{ background: a, opacity: .9, borderRadius: 8 }} /><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>{[0, 1, 2].map((n) => <i key={n} style={{ height: 34, background: 'var(--bd)', borderRadius: 6 }} />)}</div></div>;
  if (kind === 'app') return <div style={{ width: 96, height: '100%', margin: '0 auto', border: '2px solid var(--bd2)', borderRadius: 18, padding: '12px 10px', display: 'grid', gap: 7, alignContent: 'start', background: 'var(--card)' }}><i style={{ height: 44, background: a, borderRadius: 8 }} />{bar('100%', 'var(--bd)')}{bar('70%', 'var(--bd)')}<i style={{ height: 26, background: 'var(--bd)', borderRadius: 6 }} /></div>;
  if (kind === 'dashboard') return <div style={{ display: 'flex', gap: 10, height: '100%' }}><i style={{ width: 34, background: 'var(--bd)', borderRadius: 6 }} /><div style={{ flex: 1, display: 'grid', gap: 8 }}><div style={{ display: 'flex', gap: 8 }}><i style={{ flex: 1, height: 26, background: 'var(--bd)', borderRadius: 6 }} /><i style={{ flex: 1, height: 26, background: 'var(--bd)', borderRadius: 6 }} /></div><div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>{[30, 60, 45, 85, 70].map((h, n) => <i key={n} style={{ flex: 1, height: `${h}%`, background: a, borderRadius: '4px 4px 0 0' }} />)}</div></div></div>;
  if (kind === 'landing') return <div style={{ display: 'grid', gap: 10, alignContent: 'center', height: '100%', padding: '0 10%' }}>{bar('70%', 'var(--ink)', 12, 5, .8)}{bar('50%', 'var(--ink)', 12, 5, .8)}{bar('80%', 'var(--bd2)', 8)}{bar('34%', a, 30, 9999)}</div>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, height: '100%' }}><i style={{ background: a, borderRadius: 8 }} /><i style={{ background: 'var(--bd)', borderRadius: 8 }} /><i style={{ background: 'var(--bd)', borderRadius: '50%' }} /><i style={{ background: a, opacity: .6, borderRadius: 8 }} /><i style={{ background: 'var(--bd)', borderRadius: 8 }} /><i style={{ background: a, borderRadius: '50%' }} /><i style={{ background: 'var(--bd)', borderRadius: 8 }} /><i style={{ background: 'var(--bd)', borderRadius: 8 }} /></div>;
}

// Marketplace board: search and Sell a template, category pills, the featured template, then the grid of template cards.
export default function MarketBoard({ items }: { items: Item[] }) {
  const [cat, setCat] = useState<string | null>(null), [q, setQ] = useState('');
  const list = items.filter((x) => (!cat || x.category === cat) && x.title.toLowerCase().includes(q.toLowerCase()));
  const feat = !cat && !q ? items[0] : undefined; // newest approved template
  const rest = feat ? list.filter((x) => x !== feat) : list;
  return (
    <div className="cpg">
      <div style={{ padding: '80px 0 36px' }}>
        <div className="mono kick hd">Marketplace</div>
        <h1 className="hd" style={{ fontSize: 'clamp(40px,5.8vw,76px)', lineHeight: 1.04, marginTop: 20, maxWidth: 900, animationDelay: '.1s' }}>Website and app templates, <span style={{ color: 'var(--ac)' }}>ready to launch</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 600, margin: '22px 0 0', animationDelay: '.2s' }}>Browse templates built by ADITH and independent creators. Every seller and template is reviewed before it appears here.</p>
        <div className="hd" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 32, animationDelay: '.3s' }}>
          <input className="in" style={{ maxWidth: 420, height: 50, borderRadius: 9999, padding: '0 22px' }} type="search" placeholder="Search templates" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
          <Link className="pb pri" style={{ height: 50, padding: '0 26px' }} href="/sell">Sell a template</Link>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', paddingBottom: 28 }}>
        {PILLS.map(([l, k]) => <button key={l} className={`pill${cat === k ? ' on' : ''}`} onClick={() => setCat(k)}>{l}</button>)}
      </div>
      {feat && (
        <Link href={`/marketplace/${feat.slug}`} className="card rv" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(340px,100%),1fr))', gap: 40, padding: 28, alignItems: 'center', marginBottom: 24, background: 'var(--bg2)' }}>
          <div><span className="chip kick">FEATURED</span><h2 style={{ fontSize: 40, lineHeight: 1.08, marginTop: 20 }}>{feat.title}</h2><p className="mut" style={{ fontSize: 17, lineHeight: 1.6, margin: '14px 0 26px' }}>{LAB[feat.category]} &middot; by {feat.seller}</p><span className="pb pri">View details</span></div>
          <div style={{ border: '1px solid var(--bd)', borderRadius: 14, background: 'var(--bg)', overflow: 'hidden' }}><div style={{ display: 'flex', gap: 6, padding: '11px 14px', borderBottom: '1px solid var(--bd)' }}>{[0, 1, 2].map((n) => <i key={n} className="dot" style={{ background: 'var(--bd2)' }} />)}</div><div style={{ height: 250, padding: 20 }}><Thumb kind={feat.category} a="var(--ac)" /></div></div>
        </Link>)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))', gap: 16, paddingBottom: 90 }}>
        {rest.map((p, i) => (
          <Link key={p.slug} href={`/marketplace/${p.slug}`} className="card tc rv">
            <div className="th"><Thumb kind={p.category} a={ACC[i % 4]} /></div>
            <div style={{ padding: 22, display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="chip mut">{LAB[p.category]}</span><span className="mono kick">{p.price}</span></div>
              <h3 style={{ fontSize: 21, lineHeight: 1.2 }}>{p.title}</h3>
              <p className="mut" style={{ fontSize: 14, margin: 0 }}>by {p.seller}</p>
            </div>
          </Link>))}
        {list.length === 0 && <p className="mut">Nothing matches. Try another search or category.</p>}
      </div>
    </div>
  );
}
