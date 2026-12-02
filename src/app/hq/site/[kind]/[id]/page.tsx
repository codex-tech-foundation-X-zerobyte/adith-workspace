import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { KINDS } from '@/lib/siteAdmin';
import { PageHead } from '@/components/ws/Bits';
import { saveRow, deleteRow } from '../../actions';

// Editor for one piece of website content. Pictures are uploaded here; nothing needs a code change.
export default async function SiteEdit({ params, searchParams }: { params: Promise<{ kind: string; id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ kind, id }, sp] = await Promise.all([params, searchParams]), cfg = KINDS[kind];
  if (!cfg || (id === 'new' && cfg.fixed) || (id !== 'new' && !/^[0-9a-f-]{36}$/i.test(id))) notFound();
  const supabase = await createClient();
  const [{ data: row }, { data: cos }] = await Promise.all([id === 'new' ? Promise.resolve({ data: null }) : supabase.from(cfg.table).select('*').eq('id', id).maybeSingle(), supabase.from('companies').select('id, name').order('name')]);
  if (id !== 'new' && !row) notFound();
  const r = (row ?? { published: true, sort: 0 }) as Record<string, unknown>;
  return (
    <>
      <PageHead title={id === 'new' ? `Add ${cfg.one}` : cfg.fixed ? String(r.name) : `Edit ${cfg.one}`} sub={cfg.sub} right={<Link className="pb" href={`/hq/site/${kind}`}>Back to the list</Link>} />
      {sp.error && <p role="alert" style={{ color: 'var(--no)', padding: '0 8px' }}>{sp.error === 'image' ? 'The picture must be a PNG, JPG, WEBP or GIF up to 5 MB.' : sp.error === 'slug' ? 'That web address is already used. Choose another.' : 'Please check the fields and try again.'}</p>}
      <form action={saveRow.bind(null, kind, id)} className="gl" style={{ padding: 28, display: 'grid', gap: 18, maxWidth: 760 }}>
        {cfg.fields.map((f) => (
          <label key={f.name} className="mut" style={{ display: 'grid', gap: 8, fontSize: 13 }}>
            {f.type !== 'checkbox' && f.label}
            {f.type === 'text' && <input className="in" name={f.name} defaultValue={String(r[f.name] ?? '')} required={f.required} maxLength={f.max} />}
            {f.type === 'number' && <input className="in" name={f.name} type="number" defaultValue={Number(r[f.name] ?? 0)} />}
            {f.type === 'textarea' && <textarea className="in" name={f.name} defaultValue={String(r[f.name] ?? '')} maxLength={f.max} rows={f.name === 'body' ? 14 : 4} style={{ height: 'auto', padding: '12px 14px' }} />}
            {f.type === 'company' && <select className="in" name={f.name} defaultValue={String(r[f.name] ?? '')}><option value="">Group</option>{(cos ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
            {f.type === 'companies' && <span style={{ display: 'flex', gap: 16, flexWrap: 'wrap', color: 'var(--ink)', fontSize: 14 }}>{(cos ?? []).map((c) => <span key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" style={{ width: "auto", height: "auto", accentColor: "var(--ac)" }} name={f.name} value={c.id} defaultChecked={((r[f.name] as string[] | undefined) ?? []).includes(c.id)} />{c.name}</span>)}</span>}
            {f.type === 'image' && <span style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>{typeof r[f.name] === 'string' && r[f.name] ? <img src={String(r[f.name])} alt="" style={{ width: 72, height: 72, borderRadius: 12, objectFit: 'cover' }} /> : null}<input type="file" name={f.name} accept="image/png,image/jpeg,image/webp,image/gif" />{r[f.name] ? <span style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--ink)' }}><input type="checkbox" style={{ width: "auto", height: "auto", accentColor: "var(--ac)" }} name={`${f.name}__remove`} />Remove the picture</span> : null}</span>}
            {f.type === 'checkbox' && <span style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--ink)', fontSize: 14 }}><input type="checkbox" style={{ width: "auto", height: "auto", accentColor: "var(--ac)" }} name={f.name} defaultChecked={r[f.name] !== false} />{f.label}</span>}
          </label>))}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}><button className="pb pri" type="submit">Save</button></div>
      </form>
      {id !== 'new' && !cfg.fixed && <form action={deleteRow.bind(null, kind, id)} style={{ padding: '18px 8px' }}><button className="pb" type="submit">Delete this {cfg.one}</button></form>}
    </>
  );
}
