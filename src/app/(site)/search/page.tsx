import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { companies, navLinks, footerConnect } from '@/lib/site';
import { CATEGORIES } from '@/lib/market';

export const metadata: Metadata = { title: 'Search', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
type R = { k: string; t: string; d: string; h: string };
const TABS = ['All', 'Page', 'News', 'Role', 'Template'];
const PAGES: R[] = [
  ...[...navLinks, ...footerConnect.filter(([l]) => l !== 'Search')].map(([t, h]) => ({ k: 'Page', t: t as string, d: 'Page', h: h as string })),
  ...companies.map((c) => ({ k: 'Page', t: c.name, d: 'Company', h: `/companies/${c.slug}` })),
];
const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);

// Search board: a search box, kind tabs and the results from pages, news, roles and templates.
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string; t?: string }> }) {
  const sp = await searchParams, q = (sp.q ?? '').trim().slice(0, 80), tab = TABS.includes(sp.t ?? '') ? sp.t! : 'All';
  let res: R[] = [];
  if (q.length >= 2) {
    const like = `%${q.replace(/[%,()\\]/g, ' ')}%`, supabase = await createClient();
    const [posts, jobs, tpls] = await Promise.all([
      supabase.from('posts').select('slug, title, excerpt').eq('status', 'published').or(`title.ilike.${like},excerpt.ilike.${like}`).limit(10),
      supabase.from('job_openings').select('id, title, department, companies(name)').or(`title.ilike.${like},department.ilike.${like}`).limit(10),
      supabase.from('templates').select('slug, title, summary, category').eq('status', 'approved').or(`title.ilike.${like},summary.ilike.${like}`).limit(10),
    ]);
    res = [
      ...PAGES.filter((p) => (p.t + ' ' + p.d).toLowerCase().includes(q.toLowerCase())),
      ...(posts.data ?? []).map((p) => ({ k: 'News', t: p.title, d: p.excerpt ?? 'Article', h: `/blog/${p.slug}` })),
      ...(jobs.data ?? []).map((j) => ({ k: 'Role', t: j.title, d: [one(j.companies as { name: string } | { name: string }[] | null)?.name, j.department].filter(Boolean).join(', '), h: `/careers/${j.id}` })),
      ...(tpls.data ?? []).map((m) => ({ k: 'Template', t: m.title, d: `${CATEGORIES[m.category] ?? 'Template'} template`, h: `/marketplace/${m.slug}` })),
    ];
  }
  const shown = res.filter((r) => tab === 'All' || r.k === tab);
  return (
    <div className="w" style={{ paddingTop: 72, paddingBottom: 96 }}>
      <div className="mono kick hd">Search</div>
      <h1 style={{ position: 'absolute', left: -9999 }}>Search</h1>
      <form action="/search" className="cpg hd" style={{ margin: '20px 0 26px', animationDelay: '.1s' }}>
        <input className="in" name="q" defaultValue={q} placeholder="Search pages, news, roles and templates" aria-label="Search" style={{ height: 60, fontSize: 20, borderRadius: 9999, padding: '0 26px', maxWidth: 760 }} />
      </form>
      <div className="cpg" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingBottom: 26 }}>{TABS.map((t) => <Link key={t} className={`pill${t === tab ? ' on' : ''}`} href={`/search?q=${encodeURIComponent(q)}&t=${t}`}>{t}</Link>)}</div>
      {q.length < 2 ? <p className="mut">Type at least two letters to search.</p> : <>
        <div className="mono mut" style={{ marginBottom: 12 }}>{shown.length} result{shown.length === 1 ? '' : 's'}</div>
        <div style={{ maxWidth: 860 }}>
          {shown.map((r) => <Link key={r.h + r.t} href={r.h} className="srow"><span className="mono kick" style={{ width: 90, flex: 'none' }}>{r.k}</span><span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 19 }}>{r.t}</span><span className="mut" style={{ display: 'block', fontSize: 14, marginTop: 4 }}>{r.d}</span></span><span style={{ color: 'var(--ac)' }}>&rarr;</span></Link>)}
          {shown.length === 0 && <p className="mut" style={{ padding: '32px 0' }}>No results. Try a different word or <Link href="/contact" style={{ color: 'var(--ac)' }}>contact us</Link>.</p>}
        </div></>}
    </div>
  );
}
