import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { when } from '@/lib/names';
import { PageHead, StatRow } from '@/components/ws/Bits';

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);
const cols = 'minmax(0,2.2fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,1fr)';

// HQ Blog list in the workspace style: stat cards, then every post with its company, status and last change.
export default async function HqBlog({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { data } = await (await createClient()).from('posts').select('id, title, slug, status, published_at, updated_at, companies(name, accent)').order('updated_at', { ascending: false }).limit(200);
  const rows = data ?? [], live = rows.filter((r) => r.status === 'published').length;
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Blog" sub="Write posts for the public Blog page. Drafts stay private until you publish." right={<div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><Link className="pb" href="/blog">View Blog page</Link><Link className="pb pri" href="/hq/blog/new">New post</Link></div>} />
      <StatRow stats={[{ label: 'Posts', value: rows.length }, { label: 'Published', value: live }, { label: 'Drafts', value: rows.length - live, color: rows.length - live ? 'var(--warn)' : undefined }]} />
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work.</p>}
      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div className="tr mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: cols }}><span>Post</span><span className="hm">Company</span><span>Status</span><span className="hm">Updated</span></div>
        {rows.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0, padding: '12px 22px 18px' }}>No posts yet. Start with New post.</p>}
        {rows.map((r) => { const c = one(r.companies); return (
          <Link key={r.id} href={`/hq/blog/${r.id}`} className="tr" style={{ gridTemplateColumns: cols }}>
            <span style={{ minWidth: 0 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--ink)' }}>{r.title}</span><span className="mut" style={{ fontSize: 12 }}>/blog/{r.slug}</span></span>
            <span className="hm" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><i className="dot" style={{ background: c?.accent ?? 'var(--ink)' }} /><span className="mut">{c?.name ?? 'Group'}</span></span>
            <span style={{ color: r.status === 'published' ? 'var(--ac)' : 'var(--warn)' }}>{r.status === 'published' ? 'Published' : 'Draft'}</span>
            <span className="hm mut">{when(r.updated_at)}</span>
          </Link>); })}
      </div>
    </div>
  );
}
