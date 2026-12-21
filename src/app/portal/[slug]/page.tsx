import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Progress, StatusTag } from '@/components/ProjectBits';
import { when } from '@/lib/names';

export default async function PortalHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: projects }, { data: docs }, { data: reqs }, { data: cid }, { data: livePres }] = await Promise.all([
    supabase.rpc('client_portal_projects', { cid: company.id }),
    supabase.from('documents').select('id, title, created_at').eq('company_id', company.id).eq('client_visible', true).order('created_at', { ascending: false }).limit(20),
    supabase.from('client_requests').select('id, title, status').eq('company_id', company.id).order('created_at', { ascending: false }).limit(5),
    user ? supabase.from('client_ids').select('client_id').eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('presentation_sessions').select('id, title').eq('company_id', company.id).eq('status', 'live').order('started_at', { ascending: false }).limit(3),
  ]);
  const ps = (projects ?? []) as { id: string; name: string; description: string | null; status: string; tasks_done: number; tasks_total: number }[];
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Welcome</h1>
      <p className="mut">Everything {company.name} has shared with you, in one place.</p>
      {cid?.client_id && <p className="mut" style={{ fontSize: 14 }}>Your client ID is <b style={{ fontFamily: 'monospace', color: 'var(--ink)' }}>{cid.client_id}</b>. Sign in with it (or your email) and your password.</p>}
      {(livePres ?? []).map((s) => (
        <div key={s.id} className="card" style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span><span className="tag" style={{ color: 'var(--no)' }}>Live</span> <strong style={{ fontWeight: 500 }}>{s.title}</strong></span>
          <Link className="btn pri" href={`/portal/${slug}/presentations/${s.id}`}>Join presentation</Link>
        </div>))}
      <h2 style={{ fontSize: 22, marginTop: 36 }}>Your projects</h2>
      {ps.length === 0 ? <p className="mut">Nothing shared yet.</p> : (
        <div className="grid">{ps.map((p) => (
          <div key={p.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><strong style={{ fontWeight: 500 }}>{p.name}</strong><StatusTag status={p.status} /></div>
            {p.description && <div className="mut" style={{ fontSize: 14 }}><RichText text={p.description} /></div>}
            <Progress done={p.tasks_done} total={p.tasks_total} />
          </div>))}</div>)}
      <h2 style={{ fontSize: 22, marginTop: 40 }}>Documents</h2>
      {(docs ?? []).length === 0 ? <p className="mut">No documents shared yet.</p> : (
        <table><tbody>{(docs ?? []).map((d) => (
          <tr key={d.id}><td><a href={`/c/${slug}/documents/${d.id}`} style={{ color: 'var(--ink)' }}>{d.title}</a></td><td className="mut">{when(d.created_at)}</td></tr>))}</tbody></table>)}
      <h2 style={{ fontSize: 22, marginTop: 40 }}>Your latest requests</h2>
      {(reqs ?? []).length === 0 ? <p className="mut">You have not sent a request yet.</p> : (
        <table><tbody>{(reqs ?? []).map((r) => (<tr key={r.id}><td><Link href={`/portal/${slug}/requests/${r.id}`} style={{ color: 'var(--ink)' }}>{r.title}</Link></td><td><span className="tag">{r.status.replace('_', ' ')}</span></td></tr>))}</tbody></table>)}
      <p style={{ marginTop: 20 }}><Link className="btn pri" href={`/portal/${slug}/requests`}>Send a request</Link></p>
    </>
  );
}
