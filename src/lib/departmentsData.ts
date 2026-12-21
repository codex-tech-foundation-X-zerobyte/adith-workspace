import { createClient } from '@/lib/supabase/server';

export type Dept = { id: string; name: string; description: string; tagline: string; tools: string[]; head: string; headInitials: string; people: number; workload: number; members: { membershipId: string; name: string; slug: string; isAdmin: boolean }[] };
export type DeptGroup = { company: string; accent: string; slug: string; items: Dept[] };
type Co = { name: string; accent: string; slug: string };
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] : x) ?? null;
const ini = (n: string) => n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// Departments per company. Head = the department's manager, if one is assigned (there is no separate "head" field).
// Workload = share of the department's assigned tasks that are still open (same meaning as on People).
export async function departmentGroups(companyId?: string): Promise<DeptGroup[]> {
  const supabase = await createClient();
  let dq = supabase.from('departments').select('id, name, description, tagline, tools, company_id, companies(name, accent, slug)').order('name');
  let mq = supabase.from('memberships').select('id, user_id, role, department_id, company_id');
  if (companyId) { dq = dq.eq('company_id', companyId); mq = mq.eq('company_id', companyId); }
  const [{ data: ds }, { data: ms }, { data: tasks }, { data: md }] = await Promise.all([dq, mq, supabase.from('tasks').select('assignee_id, status'), supabase.from('membership_departments').select('membership_id, department_id, is_admin')]);
  const ids = Array.from(new Set((ms ?? []).map((m) => m.user_id)));
  const { data: profs } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const name = new Map<string, string>((profs ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'Colleague') as string]));
  const open = new Map<string, number>(), total = new Map<string, number>();
  for (const t of tasks ?? []) if (t.assignee_id) { total.set(t.assignee_id, (total.get(t.assignee_id) ?? 0) + 1); if (t.status !== 'done') open.set(t.assignee_id, (open.get(t.assignee_id) ?? 0) + 1); }
  const groups = new Map<string, DeptGroup>();
  for (const d of ds ?? []) {
    const c = one(d.companies as Co | Co[] | null);
    const assigned = new Set((md ?? []).filter((x) => x.department_id === d.id).map((x) => x.membership_id));
    const mem = (ms ?? []).filter((m) => m.department_id === d.id || assigned.has(m.id)), people: string[] = Array.from(new Set<string>(mem.map((m) => m.user_id as string)));
    const adminMem = new Set((md ?? []).filter((x) => x.department_id === d.id && x.is_admin).map((x) => x.membership_id));
    const headId = (mem.find((m) => adminMem.has(m.id)) ?? mem.find((m) => m.role === 'manager'))?.user_id as string | undefined, head: string = headId ? name.get(headId) ?? 'Colleague' : '';
    const t = people.reduce((n: number, u: string) => n + (total.get(u) ?? 0), 0), o = people.reduce((n: number, u: string) => n + (open.get(u) ?? 0), 0);
    const g = groups.get(d.company_id) ?? { company: c?.name ?? '', accent: c?.accent ?? 'var(--ac)', slug: c?.slug ?? '', items: [] };
    g.items.push({ id: d.id, name: d.name, description: d.description ?? '', tagline: d.tagline ?? '', tools: Array.isArray(d.tools) ? d.tools : [], head, headInitials: head ? ini(head) : '', people: people.length, workload: t ? Math.round((o / t) * 100) : 0, members: mem.map((m) => ({ membershipId: m.id, name: name.get(m.user_id) ?? 'Colleague', slug: c?.slug ?? '', isAdmin: adminMem.has(m.id) })) });
    groups.set(d.company_id, g);
  }
  return Array.from(groups.values()).sort((a, b) => a.company.localeCompare(b.company));
}

// The group's shared services: the published services HQ enters under Website.
export async function sharedServices(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('site_services').select('name').eq('published', true).order('sort');
  return (data ?? []).map((s) => s.name);
}
