import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffNames, when } from '@/lib/names';

export default async function StaffRequests({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const [{ data: reqs }, names] = await Promise.all([
    supabase.from('client_requests').select('id, title, status, requested_by, created_at').eq('company_id', company.id).order('created_at', { ascending: false }).limit(200),
    staffNames(company.id),
  ]);
  const list = reqs ?? [], openCount = list.filter((r) => r.status !== 'closed').length;
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Client requests</h1>
      <p className="mut">What clients of {company.name} have asked for. {openCount} still open.</p>
      <p className="mut" style={{ fontSize: 14 }}>Share projects from a project page and documents from the Documents page. Clients see only what you share.</p>
      {list.length === 0 ? <p className="mut" style={{ marginTop: 24 }}>No requests yet.</p> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Request</th><th>From</th><th>Status</th><th>Sent</th></tr></thead>
          <tbody>{list.map((r) => (<tr key={r.id}><td><Link href={`/c/${slug}/requests/${r.id}`} style={{ color: 'var(--ink)' }}>{r.title}</Link></td><td className="mut">{names.get(r.requested_by) ?? 'Client'}</td><td><span className="tag">{r.status.replace('_', ' ')}</span></td><td className="mut">{when(r.created_at)}</td></tr>))}</tbody></table></div>)}
    </>
  );
}
