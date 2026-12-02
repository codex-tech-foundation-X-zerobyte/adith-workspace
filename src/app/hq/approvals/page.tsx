import { createClient } from '@/lib/supabase/server';
import ApprovalsView from '@/components/ws/ApprovalsView';
import { cancel, decide } from '../../c/[slug]/approvals/actions';

export default async function HqApprovals() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase.from('approvals').select('id, title, details, status, requested_by, decision_note, created_at, companies(slug, name, accent)').order('created_at', { ascending: false }).limit(60);
  const ids = Array.from(new Set((data ?? []).map((a) => a.requested_by)));
  const { data: profs } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const name = new Map((profs ?? []).map((p) => [p.id, p.full_name || p.email || 'Colleague']));
  const rows = (data ?? []).map((a) => { const c = (Array.isArray(a.companies) ? a.companies[0] : a.companies) as { slug: string; name: string; accent: string } | null; return { id: a.id, title: a.title, status: a.status, company: c?.name ?? '', accent: c?.accent ?? 'var(--ac)', by: name.get(a.requested_by) ?? 'Colleague', at: a.created_at, slug: c?.slug ?? '', canDecide: a.requested_by !== user?.id, mine: a.requested_by === user?.id, details: a.details, note: a.decision_note }; });
  return <ApprovalsView rows={rows} sub="Requests across the group. Decide here, or open a company to see its own list." approve={(s, id) => decide.bind(null, s, id, 'approved')} reject={(s, id) => decide.bind(null, s, id, 'rejected')} withdraw={(s, id) => cancel.bind(null, s, id)} />;
}
