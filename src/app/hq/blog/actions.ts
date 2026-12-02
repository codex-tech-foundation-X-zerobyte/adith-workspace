'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = /^[0-9a-f-]{36}$/i;
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const refresh = () => { revalidatePath('/blog'); revalidatePath('/hq/blog'); };

function fields(f: FormData) {
  const title = text(f, 'title');
  const slug = slugify(text(f, 'slug') || title);
  const excerpt = text(f, 'excerpt'), body = String(f.get('body') ?? '').replace(/\r\n/g, '\n');
  const co = text(f, 'company_id'), company_id = /^[0-9a-f-]{36}$/i.test(co) ? co : null;
  const ok = title.length >= 3 && title.length <= 160 && slug.length >= 3 && excerpt.length <= 300 && body.length <= 50000;
  return ok ? { title, slug, excerpt: excerpt || null, body, company_id } : null;
}

export async function createPost(formData: FormData) {
  const v = fields(formData);
  if (!v) redirect('/hq/blog/new?error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase.from('posts').insert({ ...v, author_id: user?.id }).select('id').single();
  refresh();
  redirect(error || !data ? '/hq/blog/new?error=slug' : `/hq/blog/${data.id}?saved=1`);
}

export async function savePost(id: string, formData: FormData) {
  const v = fields(formData);
  if (!uuid.test(id) || !v) redirect(`/hq/blog/${id}/edit?error=1`);
  const { error } = await (await createClient()).from('posts').update(v).eq('id', id);
  refresh(); revalidatePath(`/blog/${v.slug}`);
  redirect(error ? `/hq/blog/${id}/edit?error=slug` : `/hq/blog/${id}?saved=1`);
}

export async function setPublished(id: string, publish: boolean) {
  if (!uuid.test(id)) redirect('/hq/blog?error=1');
  const supabase = await createClient();
  const { data } = await supabase.from('posts').update({ status: publish ? 'published' : 'draft' }).eq('id', id).select('slug').maybeSingle();
  refresh(); if (data) revalidatePath(`/blog/${data.slug}`);
  redirect(`/hq/blog/${id}${data ? '' : '?error=1'}`);
}

export async function deletePost(id: string) {
  if (!uuid.test(id)) redirect('/hq/blog?error=1');
  const { error } = await (await createClient()).from('posts').delete().eq('id', id);
  refresh();
  redirect(`/hq/blog${error ? '?error=1' : ''}`);
}
