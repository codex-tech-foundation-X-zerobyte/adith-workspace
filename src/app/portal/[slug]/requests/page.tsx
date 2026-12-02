import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { when } from '@/lib/names';
import { sendRequest } from '../../actions';

export default async function PortalRequests({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: reqs } = await supabase.from('client_requests').select('id, title, status, created_at').eq('company_id', company.id).order('created_at', { ascending: false }).limit(100);
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Requests</h1>
      <p className="mut">Ask {company.name} for something or report a problem. You will see their replies here.</p>
      <form action={sendRequest.bind(null, slug)} style={{ margin: '24px 0 32px', maxWidth: 640 }}>
        <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>What do you need?</label>
        <input id="title" name="title" required minLength={3} maxLength={160} />
        <label htmlFor="body" className="mut" style={{ fontSize: 13 }}>Details (optional)</label>
        <textarea id="body" name="body" rows={4} maxLength={4000} />
        <button className="btn pri" type="submit">Send request</button>
      </form>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. Check the details and try again.</p>}
      {(reqs ?? []).length === 0 ? <p className="mut">No requests yet.</p> : (
        <table><thead><tr><th>Request</th><th>Status</th><th>Sent</th></tr></thead>
          <tbody>{(reqs ?? []).map((r) => (<tr key={r.id}><td><Link href={`/portal/${slug}/requests/${r.id}`} style={{ color: 'var(--ink)' }}>{r.title}</Link></td><td><span className="tag">{r.status.replace('_', ' ')}</span></td><td className="mut">{when(r.created_at)}</td></tr>))}</tbody></table>)}
    </>
  );
}
