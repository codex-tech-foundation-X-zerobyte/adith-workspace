import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Markdown from '@/components/Markdown';

export const dynamic = 'force-dynamic';
type Co = { name: string; accent: string };
const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);
const get = async (slug: string) => (await (await createClient()).from('case_studies').select('title, client, year, summary, body, image_path, published, companies(name, accent)').eq('slug', slug).maybeSingle()).data;
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> { const w = await get((await params).slug); return w ? { title: w.title, description: w.summary ?? undefined } : {}; }

// Case study board: title, client and year, cover picture, the full story, and a call to action.
export default async function CaseStudy({ params }: { params: Promise<{ slug: string }> }) {
  const w = await get((await params).slug);
  if (!w) notFound();
  const c = one(w.companies as Co | Co[] | null);
  return (
    <div className="w">
      <div style={{ padding: '56px 0 0' }}><Link href="/work" className="mut" style={{ fontSize: 14 }}>&larr; All work</Link>{!w.published && <span role="status" className="chip" style={{ marginLeft: 14, color: 'var(--warn)' }}>Not published yet</span>}</div>
      <div style={{ maxWidth: 860, padding: '32px 0 40px' }}>
        <span className="chip hd" style={{ color: c?.accent ?? 'var(--ac)' }}>{c?.name ?? 'Group'}</span>
        <h1 className="hd" style={{ fontSize: 'clamp(38px,5vw,62px)', lineHeight: 1.06, marginTop: 22, animationDelay: '.1s' }}>{w.title}</h1>
        {w.summary && <p className="hd mut" style={{ fontSize: 20, lineHeight: 1.6, margin: '20px 0 0', animationDelay: '.2s' }}>{w.summary}</p>}
        <div className="mut hd" style={{ fontSize: 14, marginTop: 24 }}>{[w.client, w.year].filter(Boolean).join(' \u00b7 ')}</div>
      </div>
      {w.image_path && <img src={w.image_path} alt="" style={{ width: '100%', maxHeight: 520, objectFit: 'cover', borderRadius: 16, border: '1px solid var(--bd)' }} />}
      {w.body && <article className="art" style={{ maxWidth: 720, fontSize: 18, lineHeight: 1.75, padding: '48px 0' }}><Markdown source={w.body} /></article>}
      <div className="card rv" style={{ textAlign: 'center', padding: '56px 24px', margin: '24px 0 96px', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(28px,3.6vw,40px)' }}>Have a similar project?</h2><p className="mut" style={{ fontSize: 17, margin: '12px 0 26px' }}>Tell us what you need.</p><Link className="btn pri" style={{ height: 46, padding: '0 26px' }} href="/contact">Start a project</Link>
      </div>
    </div>
  );
}
