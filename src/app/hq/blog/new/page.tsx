import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import PostForm from '@/components/PostForm';
import { createPost } from '../actions';

export default async function NewPost({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <p><Link href="/hq/blog" className="mut">&larr; All posts</Link></p>
      <h1 style={{ fontSize: 36 }}>New post</h1>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.error === 'slug' ? 'That web address is already used. Choose another.' : 'Check the title and the lengths, then try again.'}</p>}
      <PostForm action={createPost} submit="Save draft" companies={(await (await createClient()).from('companies').select('id, name').order('name')).data ?? []} />
    </>
  );
}
