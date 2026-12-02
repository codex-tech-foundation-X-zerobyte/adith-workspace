import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { when } from '@/lib/names';

export default async function HqBlog({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { data } = await (await createClient()).from('posts').select('id, title, slug, status, published_at, updated_at').order('updated_at', { ascending: false }).limit(200);
  const rows = data ?? [];
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Blog</h1>
      <p className="mut">Write posts for the public <Link href="/blog" style={{ color: 'var(--ac)' }}>Blog page</Link>. Drafts stay private until you publish.</p>
      <p><Link className="btn pri" href="/hq/blog/new">New post</Link></p>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work.</p>}
      {rows.length === 0 ? <p className="mut">No posts yet.</p> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Title</th><th>Status</th><th>Updated</th></tr></thead>
          <tbody>{rows.map((r) => (<tr key={r.id}><td><Link href={`/hq/blog/${r.id}`} style={{ color: 'var(--ink)' }}>{r.title}</Link><div className="mut" style={{ fontSize: 12 }}>/blog/{r.slug}</div></td>
            <td><span className="tag" style={r.status === 'published' ? { color: 'var(--ac)', borderColor: 'var(--ac)' } : undefined}>{r.status === 'published' ? 'Published' : 'Draft'}</span></td><td className="mut">{when(r.updated_at)}</td></tr>))}</tbody></table></div>)}
    </>
  );
}
