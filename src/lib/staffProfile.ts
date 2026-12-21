import { createClient } from '@/lib/supabase/server';

export type StaffProfile = {
  id: string; userId: string; name: string; email: string; avatarUrl: string | null; workerId: string; role: string; company: string; accent: string; slug: string; dept: string; since: string;
  departments: string[]; jobTitle: string; phone: string; location: string; bio: string; skills: string;
  presence: string; focus: string;
  tasks: { id: string; title: string; status: string; due: string | null; project: string; projectId: string }[];
  completed: { id: string; title: string; project: string; completedAt: string | null }[];
  done: number; actions: { id: string; title: string; due: string | null; meetingId: string }[];
  projects: string[];
  attendance: { checkins30: number; reports30: number; extraMinutes30: number; lastReport: string | null };
  achievements: { id: string; title: string; description: string; awardedAt: string }[];
};
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] : x) ?? null;

// Everything on one person's page, looked up by their membership id. Row security decides who may see it.
export async function staffProfile(membershipId: string, companyId?: string): Promise<StaffProfile | null> {
  if (!/^[0-9a-f-]{36}$/i.test(membershipId)) return null;
  const supabase = await createClient();
  let q = supabase.from('memberships').select('id, user_id, role, company_id, department_id, created_at').eq('id', membershipId);
  if (companyId) q = q.eq('company_id', companyId);
  const { data: m } = await q.maybeSingle();
  if (!m) return null;
  const since30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const [prof, ts, as, md, comp, depts, pres, reps, extra, ach, wid] = await Promise.all([
    supabase.from('profiles').select('full_name, email, job_title, phone, location, bio, skills, avatar_url').eq('id', m.user_id).maybeSingle(),
    supabase.from('tasks').select('id, title, status, due_date, completed_at, project_id, projects(name)').eq('assignee_id', m.user_id).order('due_date', { ascending: true }).limit(300),
    supabase.from('meeting_actions').select('id, title, due_date, meeting_id').eq('assignee_id', m.user_id).eq('done', false).limit(100),
    supabase.from('membership_departments').select('is_primary, is_admin, department_id').eq('membership_id', m.id),
    m.company_id ? supabase.from('companies').select('name, accent, slug').eq('id', m.company_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('departments').select('id, name'),
    supabase.from('office_presence').select('status, focus, extra_hours_started_at').eq('user_id', m.user_id).maybeSingle(),
    supabase.from('daily_reports').select('report_date, checked_in_at, checked_out_at').eq('user_id', m.user_id).gte('report_date', since30).order('report_date', { ascending: false }).limit(60),
    supabase.from('extra_hours_sessions').select('started_at, ended_at').eq('user_id', m.user_id).gte('report_date', since30).limit(200),
    supabase.from('achievements').select('id, title, description, awarded_at').eq('user_id', m.user_id).order('awarded_at', { ascending: false }).limit(50),
    supabase.from('worker_ids').select('worker_id').eq('user_id', m.user_id).maybeSingle(),
  ]);
  const p = prof.data, all = ts.data ?? [], reports = reps.data ?? [];
  const co = comp.data, deptName = new Map((depts.data ?? []).map((x) => [x.id, x.name])), d = m.department_id ? { name: deptName.get(m.department_id) ?? '' } : null;
  const departments = (md.data ?? [])
    .map((r) => ({ name: (deptName.get(r.department_id) ?? '') + (r.is_admin ? ' (admin)' : ''), primary: !!r.is_primary }))
    .filter((x) => x.name)
    .sort((a, b) => Number(b.primary) - Number(a.primary))
    .map((x) => x.name);
  if (!departments.length && d?.name) departments.push(d.name);
  const projectOf = (t: (typeof all)[number]) => one(t.projects as { name: string } | { name: string }[] | null)?.name ?? '';
  return {
    id: m.id, userId: m.user_id, avatarUrl: p?.avatar_url ?? null, workerId: wid.data?.worker_id ?? '', name: p?.full_name || p?.email || 'Colleague', email: p?.email ?? '', role: m.role, company: co?.name ?? 'Group (HQ)', accent: co?.accent ?? 'var(--ac)', slug: co?.slug ?? '', dept: departments[0] ?? '', since: m.created_at,
    departments, jobTitle: p?.job_title ?? '', phone: p?.phone ?? '', location: p?.location ?? '', bio: p?.bio ?? '', skills: p?.skills ?? '',
    presence: pres.data?.extra_hours_started_at ? 'extra hours' : pres.data?.status ?? 'offline', focus: pres.data?.focus ?? '',
    tasks: all.filter((t) => t.status !== 'done').map((t) => ({ id: t.id, title: t.title, status: t.status, due: t.due_date ?? null, project: projectOf(t), projectId: t.project_id })),
    completed: all.filter((t) => t.status === 'done').slice(0, 20).map((t) => ({ id: t.id, title: t.title, project: projectOf(t), completedAt: t.completed_at ?? null })),
    done: all.filter((t) => t.status === 'done').length,
    actions: (as.data ?? []).map((a) => ({ id: a.id, title: a.title, due: a.due_date ?? null, meetingId: a.meeting_id })),
    projects: Array.from(new Set(all.map(projectOf).filter(Boolean))),
    attendance: {
      checkins30: reports.filter((r) => r.checked_in_at).length,
      reports30: reports.filter((r) => r.checked_out_at).length,
      // Extra hours are separate from official paid attendance above.
      extraMinutes30: (extra.data ?? []).reduce((sum, x) => sum + Math.max(0, Math.round(((x.ended_at ? new Date(x.ended_at).getTime() : Date.now()) - new Date(x.started_at).getTime()) / 60000)), 0),
      lastReport: reports[0]?.report_date ?? null,
    },
    achievements: (ach.data ?? []).map((a) => ({ id: a.id, title: a.title, description: a.description ?? '', awardedAt: a.awarded_at })),
  };
}
