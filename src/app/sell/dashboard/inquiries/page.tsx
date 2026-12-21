import { createClient } from '@/lib/supabase/server';
import { RichText } from '@/components/Markdown';
import { when } from '@/lib/names';

export default async function Inquiries() {
  const { data } = await (await createClient()).from('template_inquiries').select('id, name, email, message, created_at, templates(title)').order('created_at', { ascending: false }).limit(100);
  const rows = data ?? [];
  const title = (t: unknown) => ((Array.isArray(t) ? t[0] : t) as { title: string } | null)?.title;
  return (
    <>
      <h1 style={{ fontSize: 46 }}>Messages</h1>
      <p className="mut">Reply to them by email.</p>
      {rows.length === 0 ? <p className="mut">No messages yet.</p> : rows.map((r) => (
        <article key={r.id} className="t" style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><b style={{ fontWeight: 500 }}>{r.name}</b><span className="mut" style={{ fontSize: 13 }}>{when(r.created_at)}</span></div>
          <div className="mut" style={{ fontSize: 14 }}>About {title(r.templates)} · <a href={`mailto:${r.email}`} style={{ color: 'var(--ac)' }}>{r.email}</a></div>
          {r.message && <div style={{ margin: '10px 0 0' }}><RichText text={r.message} /></div>}
        </article>))}
    </>
  );
}
