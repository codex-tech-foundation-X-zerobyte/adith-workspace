import { createClient } from '@/lib/supabase/server';
import { when } from '@/lib/names';

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default async function HqDocuments() {
  const { data } = await (await createClient())
    .from('documents').select('id, title, size_bytes, created_at, companies(slug, name, accent)')
    .order('created_at', { ascending: false }).limit(200);
  const rows = data ?? [];
  const co = (c: unknown) => (Array.isArray(c) ? c[0] : c) as { slug: string; name: string; accent: string } | undefined;
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Documents</h1>
      <p className="mut">The latest files across the group.</p>
      {rows.length === 0 ? <p className="mut" style={{ marginTop: 24 }}>No documents yet.</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table><thead><tr><th>Title</th><th>Company</th><th>Size</th><th>Added</th></tr></thead>
            <tbody>{rows.map((r) => { const c = co(r.companies); return (
              <tr key={r.id}>
                <td>{c ? <a href={`/c/${c.slug}/documents/${r.id}`} style={{ color: 'var(--ink)' }}>{r.title}</a> : r.title}</td>
                <td><span style={{ borderLeft: `3px solid ${c?.accent ?? 'var(--bd)'}`, paddingLeft: 8 }}>{c?.name}</span></td>
                <td className="mut">{size(r.size_bytes)}</td><td className="mut">{when(r.created_at)}</td>
              </tr>); })}</tbody></table>
        </div>)}
    </>
  );
}
