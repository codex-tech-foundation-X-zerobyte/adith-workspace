import { createClient } from '@/lib/supabase/server';
import type { PersonRow } from '@/components/ws/PeopleView';

export async function peopleRows(companyId?: string): Promise<PersonRow[]> {
  const supabase = await createClient();
  let q = supabase.from('memberships').select('id, user_id, role, company_id, department_id, companies(name, accent, slug), departments(name)').order('created_at', { ascending: false });
  if (companyId) q = q.eq('company_id', companyId);
  const { data: ms } = await q;
  const ids = Array.from(new Set((ms ?? []).map((m) => m.user_id)));
  const [{ data: profs }, { data: tasks }] = await Promise.all([
    ids.length ? supabase.from('profiles').select('id, full_name, email').in('id', ids) : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string | null }[] }),
    supabase.from('tasks').select('assignee_id, status'),
  ]);
  const byId = new Map((profs ?? []).map((p) => [p.id, p]));
  const open = new Map<string, number>(), total = new Map<string, number>();
  for (const t of tasks ?? []) if (t.assignee_id) { total.set(t.assignee_id, (total.get(t.assignee_id) ?? 0) + 1); if (t.status !== 'done') open.set(t.assignee_id, (open.get(t.assignee_id) ?? 0) + 1); }
  const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
  return (ms ?? []).map((m) => { const co = one(m.companies as { name: string; accent: string; slug: string } | { name: string; accent: string; slug: string }[] | null), d = one(m.departments as { name: string } | { name: string }[] | null), p = byId.get(m.user_id);
    return { id: m.id, name: p?.full_name || p?.email || m.user_id.slice(0, 8), email: p?.email ?? '', role: m.role, company: co?.name ?? 'Group (HQ)', accent: co?.accent ?? 'var(--ac)', dept: d?.name ?? '', open: open.get(m.user_id) ?? 0, total: total.get(m.user_id) ?? 0, slug: co?.slug ?? '', since: '' }; });
}

// Published job openings: the design's 'Open roles' card.
export async function openRoles(companyId?: string): Promise<number> {
  const supabase = await createClient();
  let q = supabase.from('job_openings').select('id', { count: 'exact', head: true }).eq('published', true);
  if (companyId) q = q.eq('company_id', companyId);
  const { count } = await q;
  return count ?? 0;
}
