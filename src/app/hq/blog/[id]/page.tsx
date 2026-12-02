import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Markdown from '@/components/Markdown';
import { deletePost, setPublished } from '../actions';

const date = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

// Reading view: the post as a reader sees it, full width and with no form. Editing is one click away.
export default async function ReadPost({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: p } = await (await createClient()).from('posts').select('id, title, slug, excerpt, body, status, published_at, companies(name, accent)').eq('id', id).maybeSingle();
  if (!p) notFound();
  const live = p.status === 'published', c = (Array.isArray(p.companies) ? p.companies[0] : p.companies) as { name: string; accent: string } | null;
  const mins = Math.max(1, Math.round(p.body.split(/\s+/).filter(Boolean).length / 200));
  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: '8px 8px 80px' }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: 36 }}>
        <Link href="/hq/blog" className="mut">&larr; All posts</Link>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="chip" style={live ? { color: 'var(--ac)' } : { color: 'var(--warn)' }}>{live ? 'Published' : 'Draft'}</span>
          <Link className="pb" href={`/hq/blog/${id}/edit`}>Edit</Link>
          <form action={setPublished.bind(null, id, !live)}><button className="pb pri" type="submit">{live ? 'Unpublish' : 'Publish'}</button></form>
          {live && <a className="pb" href={`/blog/${p.slug}`} target="_blank" rel="noopener">View on the website</a>}
          <form action={deletePost.bind(null, id)}><button className="pb" type="submit">Delete</button></form>
        </div>
      </div>
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', marginTop: -16 }}>Saved.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. Please try again.</p>}
      <span className="chip" style={{ color: c?.accent ?? 'var(--ac)' }}>{c?.name ?? 'Group'}</span>
      <h1 style={{ fontSize: 'clamp(34px,4.6vw,56px)', lineHeight: 1.07, margin: '20px 0 0' }}>{p.title}</h1>
      <div className="mut" style={{ fontSize: 14, margin: '22px 0 40px' }}>{p.published_at && live ? `${date(p.published_at)} \u00b7 ` : ''}{mins} min read</div>
      <article className="art" style={{ fontSize: 18, lineHeight: 1.75 }}><Markdown source={p.body} /></article>
    </div>
  );
}
