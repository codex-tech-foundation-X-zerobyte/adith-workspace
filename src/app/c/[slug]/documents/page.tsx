import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffNames, when } from '@/lib/names';
import { PageHead, initials } from '@/components/ws/Bits';
import { deleteDocument, uploadDocument } from './actions';
import { shareDocument } from '../../../portal/actions';

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const kind = (m: string) => (m.includes('pdf') ? 'PDF' : m.startsWith('image/') ? 'Image' : /sheet|excel|csv/.test(m) ? 'Sheet' : /presentation|powerpoint/.test(m) ? 'Slides' : 'Doc');
const Icon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5" /></svg>;

export default async function Documents({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string; uploaded?: string; lib?: string; sel?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company || !user) notFound();
  const [{ data: docs }, { data: canManage }, names] = await Promise.all([
    supabase.from('documents').select('id, title, mime_type, size_bytes, uploaded_by, created_at, client_visible').eq('company_id', company.id).order('created_at', { ascending: false }).limit(200),
    supabase.rpc('can_approve', { cid: company.id }), staffNames(company.id),
  ]);
  const all = docs ?? [], shared = all.filter((d) => d.client_visible), lib = sp.lib === 'clients' ? 'clients' : 'all';
  const list = lib === 'clients' ? shared : all, sel = list.find((d) => d.id === sp.sel) ?? list[0];
  const href = (l: string, s?: string) => `/c/${slug}/documents?lib=${l}${s ? `&sel=${s}` : ''}`;
  return (
    <>
      <PageHead title="Documents" sub={`Libraries for ${company.name}, with access you can read.`} />
      {(sp.uploaded || sp.error) && <div role={sp.error ? 'alert' : 'status'} className="gl cd" style={{ color: sp.error ? 'var(--no)' : 'var(--ac)' }}>{sp.uploaded ? 'Uploaded.' : sp.error === 'file' ? 'That file type or size is not allowed.' : 'That did not work. Check your access.'}</div>}
      <div className="stg" style={{ display: 'grid', gridTemplateColumns: '200px minmax(0,1fr) 300px', gap: 16, alignItems: 'start' }}>
        <div className="gl" style={{ padding: 14 }}>
          <div className="mono mut" style={{ margin: '6px 8px 10px' }}>Libraries</div>
          <Link href={href('all')} className={`fo${lib === 'all' ? ' on' : ''}`}><i className="dot" style={{ background: company.accent }} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{company.name}</span><span className="mono" style={{ fontSize: 11 }}>{all.length}</span></Link>
          <Link href={href('clients')} className={`fo${lib === 'clients' ? ' on' : ''}`}><i className="dot" style={{ background: 'var(--ac)' }} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Shared with clients</span><span className="mono" style={{ fontSize: 11 }}>{shared.length}</span></Link>
        </div>
        <div className="gl" style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', gap: 12, flexWrap: 'wrap' }}>
            <span className="chip mut">{lib === 'clients' ? 'Shared with clients' : company.name}</span>
            <details style={{ position: 'relative' }}><summary className="pb pri" style={{ height: 38 }}>Upload</summary>
              <form action={uploadDocument.bind(null, slug)} className="gl cd" style={{ position: 'absolute', right: 0, top: 46, zIndex: 4, width: 320, display: 'grid', gap: 10 }}>
                <label htmlFor="file" className="mut" style={{ fontSize: 13 }}>File (PDF, Office, image or text, up to 25 MB)</label>
                <input id="file" name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx" style={{ height: 'auto', padding: 10 }} />
                <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>Title (optional)</label><input id="title" name="title" className="in" maxLength={160} />
                <button className="pb pri" type="submit">Upload file</button>
              </form></details>
          </div>
          <div className="fr mono mut" style={{ cursor: 'default', fontSize: 11, borderTop: '1px solid var(--gb)' }}><span>Name</span><span>Classification</span><span>Owner</span><span>Modified</span><span>Size</span></div>
          {list.length === 0 && <div className="mut" style={{ padding: '18px 20px' }}>No documents here yet.</div>}
          {list.map((d) => (
            <Link key={d.id} href={href(lib, d.id)} className={`fr${d.id === sel?.id ? ' on' : ''}`}>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}><span style={{ flexShrink: 0, display: 'inline-flex' }}><Icon /></span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.title}</span></span>
              <span><span className="chip" style={{ color: d.client_visible ? 'var(--ac)' : 'var(--mut)' }}>{d.client_visible ? 'Shared with clients' : 'Internal'}</span></span>
              <span className="mut">{d.uploaded_by === user.id ? 'You' : names.get(d.uploaded_by) ?? 'Colleague'}</span><span className="mut">{when(d.created_at).split(',')[0]}</span><span className="mut">{size(d.size_bytes)}</span>
            </Link>))}
        </div>
        <div className="gl cd" style={{ position: 'sticky', top: 98 }}>
          <div className="mono mut">Preview</div>
          {!sel ? <p className="mut">Select a document.</p> : (<>
            <div style={{ margin: '14px 0', padding: 16, borderRadius: 14, background: 'var(--tx)', display: 'grid', gap: 8 }} aria-hidden="true"><i style={{ height: 8, width: '45%', background: 'var(--bh)', borderRadius: 4 }} /><i style={{ height: 6, background: 'var(--gb)', borderRadius: 4 }} /><i style={{ height: 6, width: '80%', background: 'var(--gb)', borderRadius: 4 }} /><i style={{ height: 6, width: '60%', background: 'var(--gb)', borderRadius: 4 }} /></div>
            <h3 style={{ fontSize: 20, overflowWrap: 'anywhere' }}>{sel.title}</h3>
            <span className="chip" style={{ color: sel.client_visible ? 'var(--ac)' : 'var(--mut)', marginTop: 8 }}>{sel.client_visible ? 'Shared with clients' : 'Internal'}</span>
            <div className="mono mut" style={{ margin: '20px 0 6px' }}>Who can open this</div>
            <div className="mut" style={{ fontSize: 14 }}>{sel.client_visible ? `Staff of ${company.name}, HQ and the company's clients.` : `Staff of ${company.name} and HQ only.`}</div>
            <div className="mono mut" style={{ margin: '20px 0 6px' }}>Details</div>
            <div className="mut" style={{ fontSize: 14 }}>{kind(sel.mime_type)} &middot; {size(sel.size_bytes)} &middot; added by {sel.uploaded_by === user.id ? 'you' : names.get(sel.uploaded_by) ?? 'a colleague'}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 22, flexWrap: 'wrap' }}>
              <a className="pb pri" href={`/c/${slug}/documents/${sel.id}`} style={{ flex: 1 }}>Download</a>
              <form action={shareDocument.bind(null, slug, sel.id, !sel.client_visible)} style={{ flex: 1, display: 'flex' }}><button className="pb" style={{ flex: 1 }}>{sel.client_visible ? 'Stop sharing' : 'Share'}</button></form>
            </div>
            {(sel.uploaded_by === user.id || canManage) && <form action={deleteDocument.bind(null, slug, sel.id)} style={{ marginTop: 10 }}><button className="pb" style={{ width: '100%', color: 'var(--no)' }}>Delete</button></form>}
          </>)}
        </div>
      </div>
      <span className="sr">{initials(company.name)}</span>
    </>
  );
}
