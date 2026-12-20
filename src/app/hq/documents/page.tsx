import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { when } from '@/lib/names';
import { PageHead } from '@/components/ws/Bits';
import DocumentReader from '@/components/ws/DocumentReader';
import ConfirmDelete from '@/components/ws/ConfirmDelete';
import { deleteDocument } from '../../c/[slug]/documents/actions';

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const kind = (m: string) => (m.includes('pdf') ? 'PDF' : m.startsWith('image/') ? 'Image' : /sheet|excel|csv/.test(m) ? 'Sheet' : /presentation|powerpoint/.test(m) ? 'Slides' : 'Doc');
const Icon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5" /></svg>;
type Co = { slug: string; name: string; accent: string };
const co = (c: unknown) => (Array.isArray(c) ? c[0] : c) as Co | undefined;
const ell = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

// HQ Documents (design view 6, same three panes as a company's page): libraries on the left (all, shared with clients,
// one per company), the list in the middle and a preview on the right. Uploading, sharing and deleting stay on each
// company's own Documents page because they need a company to act in; the preview links there.
export default async function HqDocuments({ searchParams }: { searchParams: Promise<{ lib?: string; sel?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: cs }] = await Promise.all([
    supabase.from('documents').select('id, title, mime_type, size_bytes, created_at, client_visible, companies(slug, name, accent)').order('created_at', { ascending: false }).limit(300),
    supabase.from('companies').select('slug, name, accent').order('name'),
  ]);
  const all = data ?? [], companies = (cs ?? []) as Co[];
  const lib = sp.lib === 'clients' || companies.some((c) => c.slug === sp.lib) ? sp.lib! : 'all';
  const list = lib === 'all' ? all : lib === 'clients' ? all.filter((d) => d.client_visible) : all.filter((d) => co(d.companies)?.slug === lib);
  const sel = list.find((d) => d.id === sp.sel) ?? list[0], selCo = sel ? co(sel.companies) : undefined;
  const href = (l: string, s?: string) => `/hq/documents?lib=${l}${s ? `&sel=${s}` : ''}`;
  const heading = lib === 'all' ? 'All companies' : lib === 'clients' ? 'Shared with clients' : companies.find((c) => c.slug === lib)?.name;
  return (
    <>
      <PageHead title="Documents" sub="Libraries across the group, with access you can read." />
      <div className="stg" style={{ display: 'grid', gridTemplateColumns: '200px minmax(0,1fr) 300px', gap: 16, alignItems: 'start' }}>
        <div className="gl" style={{ padding: 14 }}>
          <div className="mono mut" style={{ margin: '6px 8px 10px' }}>Libraries</div>
          <Link href={href('all')} className={`fo${lib === 'all' ? ' on' : ''}`}><i className="dot" style={{ background: 'var(--ink)' }} /><span style={ell}>All companies</span><span className="mono" style={{ fontSize: 11 }}>{all.length}</span></Link>
          {companies.map((c) => <Link key={c.slug} href={href(c.slug)} className={`fo${lib === c.slug ? ' on' : ''}`}><i className="dot" style={{ background: c.accent }} /><span style={ell}>{c.name}</span><span className="mono" style={{ fontSize: 11 }}>{all.filter((d) => co(d.companies)?.slug === c.slug).length}</span></Link>)}
          <Link href={href('clients')} className={`fo${lib === 'clients' ? ' on' : ''}`}><i className="dot" style={{ background: 'var(--ac)' }} /><span style={ell}>Shared with clients</span><span className="mono" style={{ fontSize: 11 }}>{all.filter((d) => d.client_visible).length}</span></Link>
        </div>
        <div className="gl" style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', gap: 12, flexWrap: 'wrap' }}>
            <span className="chip mut">{heading}</span>
            {lib !== 'all' && lib !== 'clients' ? <Link className="pb pri" style={{ height: 38 }} href={`/c/${lib}/documents`}>Open in company to upload</Link> : <span className="mut" style={{ fontSize: 12 }}>Pick a company to upload</span>}
          </div>
          <div className="fr mono mut" style={{ cursor: 'default', fontSize: 11, borderTop: '1px solid var(--gb)' }}><span>Name</span><span>Classification</span><span>Company</span><span>Modified</span><span>Size</span></div>
          {list.length === 0 && <div className="mut" style={{ padding: '18px 20px' }}>No documents here yet.</div>}
          {list.map((d) => { const c = co(d.companies); return (
            <Link key={d.id} href={href(lib, d.id)} className={`fr${d.id === sel?.id ? ' on' : ''}`}>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}><span style={{ flexShrink: 0, display: 'inline-flex' }}><Icon /></span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.title}</span></span>
              <span><span className="chip" style={{ color: d.client_visible ? 'var(--ac)' : 'var(--mut)' }}>{d.client_visible ? 'Shared with clients' : 'Internal'}</span></span>
              <span className="mut" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c?.name}</span><span className="mut">{when(d.created_at).split(',')[0]}</span><span className="mut">{size(d.size_bytes)}</span>
            </Link>); })}
        </div>
        <div className="gl cd" style={{ position: 'sticky', top: 98 }}>
          <div className="mono mut">Preview</div>
          {!sel ? <p className="mut">Select a document.</p> : (<>
            <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: '10px 0 0' }}>Tap Read here to open it in the middle of the screen. No download needed.</p>
            <h3 style={{ fontSize: 20, overflowWrap: 'anywhere' }}>{sel.title}</h3>
            <span className="chip" style={{ color: sel.client_visible ? 'var(--ac)' : 'var(--mut)', marginTop: 8 }}>{sel.client_visible ? 'Shared with clients' : 'Internal'}</span>
            <div className="mono mut" style={{ margin: '20px 0 6px' }}>Who can open this</div>
            <div className="mut" style={{ fontSize: 14 }}>{sel.client_visible ? `Staff of ${selCo?.name}, HQ and the company's clients.` : `Staff of ${selCo?.name} and HQ only.`}</div>
            <div className="mono mut" style={{ margin: '20px 0 6px' }}>Details</div>
            <div className="mut" style={{ fontSize: 14 }}>{kind(sel.mime_type)} &middot; {size(sel.size_bytes)} &middot; {selCo?.name}</div>
            {selCo && <div style={{ display: 'flex', gap: 8, marginTop: 22, flexWrap: 'wrap' }}>
              <DocumentReader title={sel.title} mime={sel.mime_type} viewHref={`/c/${selCo.slug}/documents/${sel.id}?view=1`} downloadHref={`/c/${selCo.slug}/documents/${sel.id}`} />
              <a className="pb" href={`/c/${selCo.slug}/documents/${sel.id}`} style={{ flex: 1 }}>Download</a>
              <Link className="pb" href={`/c/${selCo.slug}/documents?sel=${sel.id}`} style={{ flex: 1 }}>Share</Link>
              <ConfirmDelete action={deleteDocument.bind(null, selCo.slug, sel.id, '/hq/documents')} what={`“${sel.title}”`} />
            </div>}
          </>)}
        </div>
      </div>
    </>
  );
}
