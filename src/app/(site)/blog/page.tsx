import { pageMetadata } from '@/lib/seo';
import { publicClient as createClient } from '@/lib/supabase/server';
import NewsBoard, { type Post } from '@/components/NewsBoard';
import { companies } from '@/lib/site';

export const metadata = pageMetadata('ADITH News — Launches, Products & Company Updates', 'News from ADITH and its companies: launches, product updates, careers and the road to the 10 January 2027 opening.', '/blog');
export const revalidate = 300;
const date = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

// News board: hero, category pills, featured story and the grid of stories.
export default async function News() {
  const { data } = await createClient().from('posts').select('slug, title, excerpt, body, published_at, companies(name, accent)')
    .eq('status', 'published').lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }).limit(50);
  type Row = { slug: string; title: string; excerpt: string | null; body: string; published_at: string | null; companies: { name: string; accent: string } | { name: string; accent: string }[] | null };
  const posts: Post[] = ((data ?? []) as Row[]).map((p) => {
    const co = Array.isArray(p.companies) ? p.companies[0] : p.companies;
    return { slug: p.slug, title: p.title, excerpt: p.excerpt, date: p.published_at ? date(p.published_at) : '', mins: Math.max(1, Math.round(p.body.split(/\s+/).filter(Boolean).length / 200)), co: co?.name ?? 'Group', color: co?.accent ?? 'var(--ac)' };
  });
  return (
    <div className="w">
      <div style={{ padding: '88px 0 48px' }}>
        <div className="mono kick hd">News</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 860, animationDelay: '.1s' }}>Stories from across <span style={{ color: 'var(--ac)' }}>ADITH</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 580, margin: '24px 0 0', animationDelay: '.2s' }}>Announcements, case studies and ideas from the group and its three companies.</p>
      </div>
      <NewsBoard posts={posts} cats={[{ name: 'Group', color: 'var(--ac)' }, ...companies.map((c) => ({ name: c.name, color: c.accent }))]} />
    </div>
  );
}
