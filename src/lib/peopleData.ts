import { createClient } from '@/lib/supabase/server';
import type { PersonRow } from '@/components/ws/PeopleView';

// No PostgREST embeds here: memberships reaches departments two ways
// (department_id and the membership_departments junction), so an embedded
// departments(name) is ambiguous and fails the whole query, blanking People.
// Plain selects + lookups cannot break that way.
export async function peopleRows(companyId?: string): Promise<PersonRow[]> {
  const supabase = await createClient();
  let q = supabase.from('memberships').select('id, user_id, role, company_id, department_id').order('created_at', { ascending: false });
  if (companyId) q = q.eq('company_id', companyId);
  const { data: ms, error } = await q;
  if (error) console.error('peopleRows memberships', error.message);
  const rows = ms ?? [];
  const ids = Array.from(new Set(rows.map((m) => m.user_id)));
  const companyIds = Array.from(new Set(rows.map((m) => m.company_id).filter(Boolean))) as string[];
  const [profs, tasks, md, companies, departments, wids] = await Promise.all([
    ids.length ? supabase.from('profiles').select('id, full_name, email, job_title, avatar_url').in('id', ids) : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string | null; job_title: string | null; avatar_url: string | null }[], error: null }),
    supabase.from('tasks').select('assignee_id, status'),
    supabase.from('membership_departments').select('membership_id, department_id, is_primary, is_admin'),
    companyIds.length ? supabase.from('companies').select('id, name, accent, slug').in('id', companyIds) : Promise.resolve({ data: [] as { id: string; name: string; accent: string; slug: string }[], error: null }),
    supabase.from('departments').select('id, name'),
    ids.length ? supabase.from('worker_ids').select('user_id, worker_id').in('user_id', ids) : Promise.resolve({ data: [] as { user_id: string; worker_id: string }[], error: null }),
  ]);
  for (const [label, r] of [['profiles', profs], ['tasks', tasks], ['membership_departments', md], ['companies', companies], ['departments', departments]] as const)
    if (r.error) console.error(`peopleRows ${label}`, r.error.message);
  const deptName = new Map((departments.data ?? []).map((d) => [d.id, d.name]));
  const deptsOf = new Map<string, string[]>();
  for (const r of [...(md.data ?? [])].sort((a, b) => Number(b.is_primary) - Number(a.is_primary))) {
    const dn = deptName.get(r.department_id);
    if (dn) deptsOf.set(r.membership_id, [...(deptsOf.get(r.membership_id) ?? []), r.is_admin ? `${dn} (admin)` : dn]);
  }
  const byId = new Map((profs.data ?? []).map((p) => [p.id, p]));
  const widOf = new Map((wids.data ?? []).map((w) => [w.user_id, w.worker_id]));
  const coById = new Map((companies.data ?? []).map((c) => [c.id, c]));
  const open = new Map<string, number>(), total = new Map<string, number>();
  for (const t of tasks.data ?? []) if (t.assignee_id) { total.set(t.assignee_id, (total.get(t.assignee_id) ?? 0) + 1); if (t.status !== 'done') open.set(t.assignee_id, (open.get(t.assignee_id) ?? 0) + 1); }
  return rows.map((m) => { const co = m.company_id ? coById.get(m.company_id) : undefined, p = byId.get(m.user_id);
    const legacy = m.department_id ? deptName.get(m.department_id) : undefined;
    return { id: m.id, name: p?.full_name || p?.email || m.user_id.slice(0, 8), email: p?.email ?? '', role: m.role, company: co?.name ?? 'Group (HQ)', accent: co?.accent ?? 'var(--ac)', dept: (deptsOf.get(m.id) ?? (legacy ? [legacy] : [])).join(', '), workerId: widOf.get(m.user_id) ?? '', avatarUrl: p?.avatar_url ?? null, userId: m.user_id, open: open.get(m.user_id) ?? 0, total: total.get(m.user_id) ?? 0, slug: co?.slug ?? '', since: '' }; });
}

export async function openRoles(companyId?: string): Promise<number> {
  const supabase = await createClient();
  let q = supabase.from('job_openings').select('id', { count: 'exact', head: true }).eq('published', true);
  if (companyId) q = q.eq('company_id', companyId);
  const { count } = await q;
  return count ?? 0;
}
