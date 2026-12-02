'use client';
import { useState } from 'react';
import Link from 'next/link';

export type Post = { slug: string; title: string; excerpt: string | null; date: string; mins: number; co: string; color: string };

// News board: category pills, the featured story, then the grid of stories.
export default function NewsBoard({ posts, cats }: { posts: Post[]; cats: { name: string; color: string }[] }) {
  const [f, setF] = useState('All');
  const list = posts.filter((p) => f === 'All' || p.co === f);
  const feat = list[0], rest = list.slice(1);
  const meta = (p: Post) => `${p.date} \u00b7 ${p.mins} min read`;
  return (
    <div className="cpg">
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', paddingBottom: 30 }}>
        <button className={`pill${f === 'All' ? ' on' : ''}`} onClick={() => setF('All')}>All</button>
        {cats.map((c) => <button key={c.name} className={`pill${f === c.name ? ' on' : ''}`} onClick={() => setF(c.name)}><i className="dot" style={{ background: c.color }} />{c.name}</button>)}
      </div>
      {feat && (
        <Link href={`/blog/${feat.slug}`} className="post rv" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', marginBottom: 20 }}>
          <div className="ph" style={{ height: '100%', minHeight: 300, borderBottom: 0, borderRight: '1px solid var(--bd)' }} aria-hidden="true" />
          <div style={{ padding: 40, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16 }}>
            <span className="chip" style={{ color: feat.color, alignSelf: 'flex-start' }}>{feat.co}</span>
            <h2 style={{ fontSize: 36, lineHeight: 1.1 }}>{feat.title}</h2>
            {feat.excerpt && <p className="mut" style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>{feat.excerpt}</p>}
            <span className="mono mut" style={{ fontSize: 11 }}>{meta(feat)}</span>
          </div>
        </Link>)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 20, paddingBottom: 96 }}>
        {rest.map((p) => (
          <Link key={p.slug} href={`/blog/${p.slug}`} className="post rv">
            <div className="ph" aria-hidden="true" />
            <div style={{ padding: '6px 24px 26px', display: 'grid', gap: 12 }}>
              <span className="chip" style={{ color: p.color, justifySelf: 'start' }}>{p.co}</span>
              <h3 style={{ fontSize: 22, lineHeight: 1.2 }}>{p.title}</h3>
              <span className="mono mut" style={{ fontSize: 11 }}>{meta(p)}</span>
            </div>
          </Link>))}
        {list.length === 0 && <p className="mut">No stories here yet. Check back soon.</p>}
      </div>
    </div>
  );
}
