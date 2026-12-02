import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffNames } from '@/lib/names';
import ApprovalsView from '@/components/ws/ApprovalsView';
import { cancel, decide, requestApproval } from './actions';

export default async function Approvals({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company || !user) notFound();
  const [{ data: items }, { data: canDecide }, names] = await Promise.all([
    supabase.from('approvals').select('id, title, details, status, requested_by, decision_note, created_at').eq('company_id', company.id).order('created_at', { ascending: false }).limit(100),
    supabase.rpc('can_approve', { cid: company.id }), staffNames(company.id),
  ]);
  const rows = (items ?? []).map((i) => ({ id: i.id, title: i.title, status: i.status, company: company.name, accent: company.accent, by: names.get(i.requested_by) ?? 'Colleague', at: i.created_at, slug, canDecide: !!canDecide && i.requested_by !== user.id, mine: i.requested_by === user.id, details: i.details, note: i.decision_note }));
  return (
    <ApprovalsView rows={rows} sub="Requests that follow the org chart, with a record of every decision."
      approve={(s, id) => decide.bind(null, s, id, 'approved')} reject={(s, id) => decide.bind(null, s, id, 'rejected')} withdraw={(s, id) => cancel.bind(null, s, id)}>
      <details className="npd" open={!!sp.error}>
        <summary className="pb">+ New request</summary>
        <form action={requestApproval.bind(null, slug)} style={{ display: 'grid', gap: 12 }}>
          <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>What do you need approved?</label><input id="title" name="title" className="in" required minLength={3} maxLength={160} />
          <label htmlFor="details" className="mut" style={{ fontSize: 13 }}>Details (optional)</label><textarea id="details" name="details" rows={3} maxLength={4000} />
          {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>That did not work. Check the details and your access.</p>}
          <button className="pb pri" type="submit" style={{ width: 'fit-content' }}>Send request</button>
        </form>
      </details>
    </ApprovalsView>
  );
}
