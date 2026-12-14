import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';

export const STAGES = ['submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'accepted', 'rejected', 'withdrawn'] as const;
export const STAGE_LABEL: Record<string, string> = { submitted: 'Submitted', under_review: 'Under review', shortlisted: 'Shortlisted', interview_scheduled: 'Interview scheduled', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn' };
export const LEAVE_TYPES: Record<string, string> = { annual: 'Annual leave', sick: 'Sick leave', parental: 'Parental leave', compassionate: 'Compassionate leave', unpaid: 'Unpaid leave', other: 'Other leave' };
// The funnel counts people who reached each stage or went past it. Rejected and withdrawn people count only under Submitted.
const RANK: Record<string, number> = { submitted: 0, under_review: 1, shortlisted: 2, interview_scheduled: 3, accepted: 4 };
const FUNNEL = ['submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'accepted'] as const;

export type Co = { id: string; name: string; accent: string };
export type Leave = { id: string; companyId: string; company: string; userId: string; who: string; type: string; startsOn: string; endsOn: string; note: string; status: string; decisionNote: string; mine: boolean };
export type Task = { id: string; title: string; done: boolean };
export type Onb = { id: string; companyId: string; company: string; name: string; role: string; startsOn: string | null; tasks: Task[]; pct: number };
export type Iv = { id: string; name: string; role: string; company: string; attempt: number; status: string; score: number | null; flag: string | null; at: string; summary: string; breakdown: Record<string, number> | null; transcript: { role: string; text: string }[] };
export type Blk = { group: string; person: string; kinds: string[]; at: string };
export type App = { id: string; reference: string; score: number | null; companyId: string; company: string; name: string; job: string; stage: string; at: string };

// Everything the Human resources page shows. Row security and hr_is_officer decide what each person receives;
// a person who is not an HR officer only gets their own leave.
export async function loadHr(companyId?: string) {
  const supabase = await createClient(), a = await getAccess();
  const uid = a?.user.id ?? '';
  const { data: cos } = await supabase.from('companies').select('id, name, accent').order('name');
  const companies = ((cos ?? []) as Co[]).filter((c) => !companyId || c.id === companyId);
  const officer: Record<string, boolean> = {};
  await Promise.all(companies.map(async (c) => { officer[c.id] = !!(await supabase.rpc('hr_is_officer', { cid: c.id })).data; }));
  const isOfficer = Object.values(officer).some(Boolean);
  const mine = (a?.staff ?? []).filter((c) => !companyId || c.id === companyId);
  // keeps the query's own type; the cast only reaches .eq so the compiler does not unfold the query builder
  const scope = <T,>(q: T, col = 'company_id'): T => (companyId ? (q as unknown as { eq: (c: string, v: string) => T }).eq(col, companyId) : q);

  const [{ data: lv }, { data: hc }, { data: jobs }, { data: apps }, { data: ob }, { data: tk }, { data: hm }, { data: ivs }, { data: bls }] = await Promise.all([
    scope(supabase.from('hr_leave_requests').select('id, company_id, user_id, leave_type, starts_on, ends_on, note, status, decision_note, created_at').order('starts_on', { ascending: false }).limit(200)),
    isOfficer ? supabase.rpc('hr_headcount') : Promise.resolve({ data: [] as { company_id: string; headcount: number; new_hires: number; on_leave: number }[] }),
    isOfficer ? scope(supabase.from('job_openings').select('id, company_id, title, published')) : Promise.resolve({ data: [] as { id: string; company_id: string; title: string; published: boolean }[] }),
    isOfficer ? supabase.from('job_applications').select('id, reference, job_id, name, stage, created_at, profile').order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: [] as { id: string; reference: string; job_id: string; name: string; stage: string; created_at: string; profile: { interview?: { score?: number } } | null }[] }),
    isOfficer ? scope(supabase.from('hr_onboarding').select('id, company_id, person_name, role_title, starts_on').order('created_at', { ascending: false }).limit(100)) : Promise.resolve({ data: [] as { id: string; company_id: string; person_name: string; role_title: string | null; starts_on: string | null }[] }),
    isOfficer ? supabase.from('hr_onboarding_tasks').select('id, onboarding_id, position, title, done').order('position').limit(1000) : Promise.resolve({ data: [] as { id: string; onboarding_id: string; position: number; title: string; done: boolean }[] }),
    a?.isHq ? supabase.from('hr_members').select('id, user_id, company_id') : Promise.resolve({ data: [] as { id: string; user_id: string; company_id: string | null }[] }),
    isOfficer ? supabase.from('careers_interviews').select('id, job_id, details, attempt_no, status, score, flag, created_at, summary, breakdown, transcript').neq('status', 'abandoned').order('created_at', { ascending: false }).limit(60) : Promise.resolve({ data: [] as never[] }),
    isOfficer ? supabase.from('careers_blocklist').select('group_id, kind, person, created_at').is('lifted_at', null).order('created_at', { ascending: false }).limit(150) : Promise.resolve({ data: [] as never[] }),
  ]);

  const ids = Array.from(new Set<string>([...(lv ?? []).map((l) => l.user_id), ...(hm ?? []).map((m) => m.user_id)]));
  const { data: ps } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map((ps ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'Colleague') as string]));
  const co = new Map(companies.map((c) => [c.id, c.name]));

  const leave: Leave[] = (lv ?? []).map((l) => ({ id: l.id, companyId: l.company_id, company: co.get(l.company_id) ?? '', userId: l.user_id, who: who.get(l.user_id) ?? 'Colleague', type: l.leave_type, startsOn: l.starts_on, endsOn: l.ends_on, note: l.note ?? '', status: l.status, decisionNote: l.decision_note ?? '', mine: l.user_id === uid }));

  const hcRows = (hc ?? []) as { company_id: string; headcount: number; new_hires: number; on_leave: number }[];
  const rows = hcRows.filter((r) => !companyId || r.company_id === companyId);
  const stats = { headcount: rows.reduce((n, r) => n + r.headcount, 0), newHires: rows.reduce((n, r) => n + r.new_hires, 0), onLeave: rows.reduce((n, r) => n + r.on_leave, 0), openRoles: (jobs ?? []).filter((j) => j.published).length };
  const bars = rows.map((r) => ({ id: r.company_id, name: co.get(r.company_id) ?? '', accent: companies.find((c) => c.id === r.company_id)?.accent ?? 'var(--ac)', value: r.headcount })).filter((b) => b.name);

  const jobMap = new Map((jobs ?? []).map((j) => [j.id, j]));
  const applications: App[] = ((apps ?? []) as { id: string; reference: string; job_id: string; name: string; stage: string; created_at: string; profile: { interview?: { score?: number } } | null }[])
    .filter((x) => jobMap.has(x.job_id)).map((x) => ({ id: x.id, reference: x.reference, score: x.profile?.interview?.score ?? null, companyId: jobMap.get(x.job_id)!.company_id, company: co.get(jobMap.get(x.job_id)!.company_id) ?? '', name: x.name, job: jobMap.get(x.job_id)!.title, stage: x.stage, at: x.created_at }));
  const funnel = FUNNEL.map((s) => ({ stage: s, label: STAGE_LABEL[s], value: applications.filter((x) => (s === 'submitted' ? true : (RANK[x.stage] ?? -1) >= RANK[s])).length }));

  const tasksBy = new Map<string, Task[]>();
  for (const t of tk ?? []) tasksBy.set(t.onboarding_id, [...(tasksBy.get(t.onboarding_id) ?? []), { id: t.id, title: t.title, done: t.done }]);
  const onboarding: Onb[] = (ob ?? []).map((o) => { const tasks = tasksBy.get(o.id) ?? []; return { id: o.id, companyId: o.company_id, company: co.get(o.company_id) ?? '', name: o.person_name, role: o.role_title ?? '', startsOn: o.starts_on, tasks, pct: tasks.length ? Math.round((tasks.filter((t) => t.done).length / tasks.length) * 100) : 0 }; });

  const interviews: Iv[] = ((ivs ?? []) as unknown as { id: string; job_id: string; details: { name?: string }; attempt_no: number; status: string; score: number | null; flag: string | null; created_at: string; summary: string | null; breakdown: Record<string, number> | null; transcript: { role: string; text: string }[] }[])
    .filter((x) => jobMap.has(x.job_id)).map((x) => ({ id: x.id, name: x.details?.name ?? 'Applicant', role: jobMap.get(x.job_id)!.title, company: co.get(jobMap.get(x.job_id)!.company_id) ?? '', attempt: x.attempt_no, status: x.status, score: x.score, flag: x.flag, at: x.created_at, summary: x.summary ?? '', breakdown: x.breakdown, transcript: x.transcript ?? [] }));
  const blockMap = new Map<string, Blk>();
  for (const b of (bls ?? []) as unknown as { group_id: string; kind: string; person: string | null; created_at: string }[]) { const g = blockMap.get(b.group_id) ?? { group: b.group_id, person: b.person ?? 'Applicant', kinds: [], at: b.created_at }; g.kinds.push(b.kind); blockMap.set(b.group_id, g); }
  const blocks = [...blockMap.values()];
  const officers = (hm ?? []).map((m) => ({ id: m.id, name: who.get(m.user_id) ?? 'Colleague', company: m.company_id ? co.get(m.company_id) ?? 'A company' : 'Whole group' }));
  return { uid, isHq: !!a?.isHq, isOfficer, officer, companies, mine, leave, stats, bars, funnel, applications, interviews, blocks, onboarding, officers };
}
