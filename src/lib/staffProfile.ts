import { createClient } from '@/lib/supabase/server';

export type StaffProfile = {
  id: string; name: string; email: string; role: string; company: string; accent: string; slug: string; dept: string; since: string;
  tasks: { id: string; title: string; status: string; due: string | null; project: string; projectId: string }[];
  done: number; actions: { id: string; title: string; due: string | null; meetingId: string }[];
};
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] : x) ?? null;

// Everything on one person's page, looked up by their membership id. Row security decides who may see it.
export async function staffProfile(membershipId: string, companyId?: string): Promise<StaffProfile | null> {
  if (!/^[0-9a-f-]{36}$/i.test(membershipId)) return null;
  const supabase = await createClient();
  let q = supabase.from('memberships').select('id, user_id, role, company_id, created_at, companies(name, accent, slug), departments(name)').eq('id', membershipId);
  if (companyId) q = q.eq('company_id', companyId);
  const { data: m } = await q.maybeSingle();
  if (!m) return null;
  const [{ data: p }, { data: ts }, { data: as }] = await Promise.all([
    supabase.from('profiles').select('full_name, email').eq('id', m.user_id).maybeSingle(),
    supabase.from('tasks').select('id, title, status, due_date, project_id, projects(name)').eq('assignee_id', m.user_id).order('due_date', { ascending: true }).limit(300),
    supabase.from('meeting_actions').select('id, title, due_date, meeting_id').eq('assignee_id', m.user_id).eq('done', false).limit(100),
  ]);
  const co = one(m.companies as { name: string; accent: string; slug: string } | { name: string; accent: string; slug: string }[] | null), d = one(m.departments as { name: string } | { name: string }[] | null);
  const all = ts ?? [];
  return {
    id: m.id, name: p?.full_name || p?.email || 'Colleague', email: p?.email ?? '', role: m.role, company: co?.name ?? 'Group (HQ)', accent: co?.accent ?? 'var(--ac)', slug: co?.slug ?? '', dept: d?.name ?? '', since: m.created_at,
    tasks: all.filter((t) => t.status !== 'done').map((t) => ({ id: t.id, title: t.title, status: t.status, due: t.due_date ?? null, project: one(t.projects as { name: string } | { name: string }[] | null)?.name ?? '', projectId: t.project_id })),
    done: all.filter((t) => t.status === 'done').length,
    actions: (as ?? []).map((a) => ({ id: a.id, title: a.title, due: a.due_date ?? null, meetingId: a.meeting_id })),
  };
}
