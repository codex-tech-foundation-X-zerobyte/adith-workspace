import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Markdown, { slugify } from '@/components/Markdown';

export const dynamic = 'force-dynamic';
const get = async (slug: string) =>
  (await (await createClient()).from('posts').select('id, title, excerpt, body, status, published_at, companies(name, accent)').eq('slug', slug).maybeSingle()).data;
const date = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
type Co = { name: string; accent: string } | { name: string; accent: string }[] | null;
const co = (c: Co) => (Array.isArray(c) ? c[0] : c);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await get((await params).slug);
  return p ? { title: p.title, description: p.excerpt ?? undefined } : {};
}

// Article board: back link, category, title, date and read time, "On this page" list beside the text, then more stories.
// There is no cover image or author name in the data, so those parts of the design are left out.
export default async function Post({ params }: { params: Promise<{ slug: string }> }) {
  const p = await get((await params).slug);
  if (!p) notFound();
  const isDraft = p.status !== 'published'; // only HQ can read a draft, so this is a preview
  const c = co(p.companies as Co), mins = Math.max(1, Math.round(p.body.split(/\s+/).filter(Boolean).length / 200));
  const toc = p.body.split('\n').map((l: string) => /^#{1,2}\s+(.+)$/.exec(l)?.[1]).filter(Boolean) as string[];
  const { data: more } = await (await createClient()).from('posts').select('slug, title, companies(name, accent)').eq('status', 'published').neq('id', p.id).order('published_at', { ascending: false }).limit(3);
  return (
    <div className="w">
      <div style={{ padding: '56px 0 0' }}><Link href="/blog" className="mut hd" style={{ fontSize: 14 }}>&larr; All news</Link>{isDraft && <span role="status" className="chip" style={{ marginLeft: 14, color: 'var(--warn)' }}>Draft preview, not public</span>}</div>
      <div style={{ maxWidth: 860, padding: '32px 0 44px' }}>
        <span className="chip hd" style={{ color: c?.accent ?? 'var(--ac)' }}>{c?.name ?? 'Group'}</span>
        <h1 className="hd" style={{ fontSize: 'clamp(38px,5vw,62px)', lineHeight: 1.06, marginTop: 22, animationDelay: '.1s' }}>{p.title}</h1>
        <div className="hd mut" style={{ fontSize: 14, marginTop: 30, animationDelay: '.2s' }}>{p.published_at ? `${date(p.published_at)} \u00b7 ` : ''}{mins} min read</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 64, padding: '24px 0 96px', alignItems: 'flex-start', borderTop: '1px solid var(--bd)' }}>
        {toc.length > 0 && <nav aria-label="On this page" style={{ flex: '0 0 220px', position: 'sticky', top: 24 }}>
          <div className="mono mut" style={{ margin: '24px 0 14px' }}>On this page</div>
          <div style={{ display: 'grid', gap: 12, fontSize: 14 }}>{toc.map((t) => <a key={t} href={`#${slugify(t)}`} className="mut toc">{t}</a>)}</div>
        </nav>}
        <article className="art" style={{ flex: '1 1 560px', maxWidth: 720, fontSize: 18, lineHeight: 1.75, paddingTop: 24 }}><Markdown source={p.body} /></article>
      </div>
      {(more ?? []).length > 0 && <>
        <div className="rv" style={{ paddingBottom: 20 }}><div className="mono kick">Keep reading</div><h2 style={{ fontSize: 'clamp(30px,4vw,48px)', lineHeight: 1.1, marginTop: 14, maxWidth: 760 }}>More from ADITH.</h2></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16, padding: '36px 0 96px' }}>
          {(more ?? []).map((r) => <Link key={r.slug} href={`/blog/${r.slug}`} className="card rv"><span className="mono" style={{ color: co(r.companies as Co)?.accent ?? 'var(--ac)' }}>{(co(r.companies as Co)?.name ?? 'Group').toUpperCase()}</span><h3 style={{ fontSize: 21, marginTop: 22, lineHeight: 1.25 }}>{r.title}</h3></Link>)}
        </div></>}
    </div>
  );
}
