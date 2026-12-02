import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import PostForm from '@/components/PostForm';
import { deletePost, savePost, setPublished } from '../../actions';

export default async function EditPost({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: p } = await (await createClient()).from('posts').select('id, title, slug, excerpt, body, status, company_id').eq('id', id).maybeSingle();
  if (!p) notFound();
  const live = p.status === 'published';
  return (
    <>
      <p><Link href={`/hq/blog/${id}`} className="mut">&larr; Back to the post</Link></p>
      <h1 style={{ fontSize: 36 }}>{p.title}</h1>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '10px 0 24px' }}>
        <span className="tag" style={live ? { color: 'var(--ac)', borderColor: 'var(--ac)' } : undefined}>{live ? 'Published' : 'Draft'}</span>
        <a className="btn" href={`/blog/${p.slug}`} target="_blank" rel="noopener">{live ? 'View on the website' : 'Open the web page'}</a>
        <form action={setPublished.bind(null, id, !live)}><button className="btn pri" type="submit">{live ? 'Unpublish' : 'Publish'}</button></form>
        <form action={deletePost.bind(null, id)}><button className="btn" type="submit">Delete</button></form>
      </div>
      {sp.saved && <p role="status" style={{ color: 'var(--ac)' }}>Saved.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.error === 'slug' ? 'That web address is already used. Choose another.' : 'Check the title and the lengths, then try again.'}</p>}
      <PostForm action={savePost.bind(null, id)} post={p} submit="Save changes" companies={(await (await createClient()).from('companies').select('id, name').order('name')).data ?? []} />
    </>
  );
}
