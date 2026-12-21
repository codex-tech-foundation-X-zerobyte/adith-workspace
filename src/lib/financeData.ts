import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';

export const STATUS_LABEL: Record<string, string> = { pending_finance: 'With finance', pending_department: 'With department admin', pending_final: 'With main admin', approved: 'Approved, awaiting payment', paid: 'Paid, awaiting reconciliation', reconciled: 'Reconciled', rejected: 'Rejected', returned: 'Sent back to you', cancelled: 'Cancelled' };
export const STEPS = ['finance', 'department', 'final', 'paid', 'reconciled'] as const;
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] : x) ?? null;

export const money = (minor: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(minor / 100);
export const moneyShort = (minor: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(minor / 100);
// "1,250.50" becomes 125050 (minor units); anything else is refused
export function parseAmount(v: FormDataEntryValue | null): number | null {
  const n = Number(String(v ?? '').replace(/[,\s]/g, ''));
  return Number.isFinite(n) && n > 0 && n < 1e10 ? Math.round(n * 100) : null;
}

export type Req = { id: string; companyId: string; company: string; accent: string; departmentId: string | null; dept: string; requesterId: string; requester: string; title: string; details: string; vendor: string; category: string; amount: number; neededBy: string | null; status: string; version: number; paidAmount: number | null; paymentRef: string | null; paidBy: string | null; reconciledBy: string | null; variance: string | null; createdAt: string };
export type Review = { id: string; requestId: string; version: number; step: string; reviewer: string; decision: string; note: string; covering: boolean; at: string };
export type Budget = { id: string; companyId: string; company: string; deptId: string | null; dept: string; category: string | null; name: string; period: string; startsOn: string; amount: number; pending: number; approved: number; paid: number; reconciled: number };
export type Alloc = { id: string; from: string; to: string; fromName: string; toName: string; amount: number; period: string; note: string; at: string };
export type Renewal = { id: string; companyId: string; company: string; name: string; amount: number; frequency: string; nextDue: string; critical: boolean };
export type Me = { id: string; isHq: boolean; memberships: { company_id: string | null; role: string; department_id: string | null }[]; deptAdminOf: string[]; fin: Record<string, { manager: boolean; finance: boolean; admin: boolean }> };

// Which review (if any) the person can do right now. The database makes the same checks; this only decides what to show.
export function myStep(r: Req, me: Me): 'finance' | 'department' | 'final' | null {
  if (r.requesterId === me.id) return null;
  const f = me.fin[r.companyId];
  if (r.status === 'pending_finance') return f?.finance ? 'finance' : null;
  if (r.status === 'pending_department') {
    const mine = (r.departmentId ? me.deptAdminOf.includes(r.departmentId) : false) || me.memberships.some((m) => m.company_id === r.companyId && (m.role === 'company_admin' || (m.role === 'manager' && r.departmentId && m.department_id === r.departmentId)));
    return mine || me.isHq ? 'department' : null;
  }
  return r.status === 'pending_final' && me.isHq ? 'final' : null;
}
export const canPay = (r: Req, me: Me) => r.status === 'approved' && !!me.fin[r.companyId]?.manager && r.requesterId !== me.id;
export const canReconcile = (r: Req, me: Me) => r.status === 'paid' && !!me.fin[r.companyId]?.finance && r.paidBy !== me.id && r.requesterId !== me.id;

// Everything the Finance page shows, for the group or one company. Row security limits what each person receives.
export async function loadFinance(companyId?: string) {
  const supabase = await createClient(), a = await getAccess();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: st }, { data: cos }, { data: deps }, { data: ms }] = await Promise.all([
    supabase.from('finance_settings').select('currency').eq('id', 1).maybeSingle(),
    supabase.from('companies').select('id, name, accent').order('name'),
    supabase.from('departments').select('id, name, company_id').order('name'),
    supabase.from('memberships').select('id, company_id, role, department_id').eq('user_id', user?.id ?? ''),
  ]);
  const currency = (st?.currency as string) || 'NGN', companies = (cos ?? []).filter((c) => !companyId || c.id === companyId);
  const fin: Me['fin'] = {};
  await Promise.all(companies.map(async (c) => {
    const [m, f, ad] = await Promise.all([supabase.rpc('fin_is_manager', { cid: c.id }), supabase.rpc('fin_is_finance', { cid: c.id }), supabase.rpc('is_company_admin', { cid: c.id })]);
    fin[c.id as string] = { manager: !!m.data, finance: !!f.data, admin: !!ad.data };
  }));
  const myMemIds = (ms ?? []).map((m) => m.id as string);
  const { data: md } = myMemIds.length ? await supabase.from('membership_departments').select('department_id').in('membership_id', myMemIds).eq('is_admin', true) : { data: [] as { department_id: string }[] };
  const me: Me = { id: user?.id ?? '', isHq: !!a?.isHq, memberships: (ms ?? []) as Me['memberships'], deptAdminOf: (md ?? []).map((x) => x.department_id as string), fin };
  // keeps the query's own type; the cast only reaches .eq so the compiler does not unfold the query builder
  const scope = <T,>(q: T, col = 'company_id'): T => (companyId ? (q as unknown as { eq: (c: string, v: string) => T }).eq(col, companyId) : q);
  const [{ data: rq }, { data: rv }, { data: bg }, { data: bs }, { data: al }, { data: rn }, { data: fm }] = await Promise.all([
    scope(supabase.from('finance_requests').select('id, company_id, department_id, requester_id, title, details, vendor, category, amount, needed_by, status, version, paid_amount, payment_ref, paid_by, reconciled_by, variance_note, created_at').order('created_at', { ascending: false }).limit(300)),
    supabase.from('finance_reviews').select('id, request_id, version, step, reviewer_id, decision, note, covering, created_at').order('created_at').limit(2000),
    scope(supabase.from('finance_budgets').select('id, company_id, department_id, category, name, period, starts_on, amount').eq('archived', false).order('starts_on', { ascending: false })),
    supabase.rpc('fin_budget_status', { p_company: companyId ?? null }),
    supabase.from('finance_allocations').select('id, from_company, to_company, amount, period_label, note, created_at').order('created_at', { ascending: false }).limit(200),
    scope(supabase.from('finance_renewals').select('id, company_id, name, amount, frequency, next_due, critical').eq('archived', false).order('next_due')),
    a?.isHq ? supabase.from('finance_members').select('id, user_id, company_id, role') : Promise.resolve({ data: [] as { id: string; user_id: string; company_id: string | null; role: string }[] }),
  ]);
  const ids = Array.from(new Set<string>([...(rq ?? []).flatMap((r) => [r.requester_id, r.paid_by, r.reconciled_by]), ...(rv ?? []).map((r) => r.reviewer_id), ...(fm ?? []).map((m) => m.user_id)].filter(Boolean) as string[]));
  const { data: ps } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map((ps ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'Colleague') as string]));
  const co = new Map((cos ?? []).map((c) => [c.id as string, c])), dn = new Map((deps ?? []).map((d) => [d.id as string, d.name as string]));
  const requests: Req[] = (rq ?? []).map((r) => ({ id: r.id, companyId: r.company_id, company: (co.get(r.company_id)?.name as string) ?? '', accent: (co.get(r.company_id)?.accent as string) ?? 'var(--ac)', departmentId: r.department_id, dept: r.department_id ? dn.get(r.department_id) ?? '' : '', requesterId: r.requester_id, requester: who.get(r.requester_id) ?? 'Colleague', title: r.title, details: r.details, vendor: r.vendor ?? '', category: r.category, amount: Number(r.amount), neededBy: r.needed_by, status: r.status, version: r.version, paidAmount: r.paid_amount == null ? null : Number(r.paid_amount), paymentRef: r.payment_ref, paidBy: r.paid_by, reconciledBy: r.reconciled_by, variance: r.variance_note, createdAt: r.created_at }));
  const reviews: Review[] = (rv ?? []).filter((r) => requests.some((q) => q.id === r.request_id)).map((r) => ({ id: r.id, requestId: r.request_id, version: r.version, step: r.step, reviewer: who.get(r.reviewer_id) ?? 'Colleague', decision: r.decision, note: r.note ?? '', covering: r.covering, at: r.created_at }));
  const stat = new Map(((bs ?? []) as { budget_id: string; pending: number; approved: number; paid: number; reconciled: number }[]).map((s) => [s.budget_id, s]));
  const budgets: Budget[] = (bg ?? []).map((b) => { const s = stat.get(b.id); return { id: b.id, companyId: b.company_id, company: (co.get(b.company_id)?.name as string) ?? '', deptId: b.department_id, dept: b.department_id ? dn.get(b.department_id) ?? '' : '', category: b.category, name: b.name, period: b.period, startsOn: b.starts_on, amount: Number(b.amount), pending: Number(s?.pending ?? 0), approved: Number(s?.approved ?? 0), paid: Number(s?.paid ?? 0), reconciled: Number(s?.reconciled ?? 0) }; });
  const allocs: Alloc[] = (al ?? []).filter((x) => !companyId || x.from_company === companyId || x.to_company === companyId).map((x) => ({ id: x.id, from: x.from_company, to: x.to_company, fromName: (co.get(x.from_company)?.name as string) ?? '', toName: (co.get(x.to_company)?.name as string) ?? '', amount: Number(x.amount), period: x.period_label, note: x.note ?? '', at: x.created_at }));
  const renewals: Renewal[] = (rn ?? []).map((x) => ({ id: x.id, companyId: x.company_id, company: (co.get(x.company_id)?.name as string) ?? '', name: x.name, amount: Number(x.amount), frequency: x.frequency, nextDue: x.next_due, critical: x.critical }));
  const members = (fm ?? []).map((m) => ({ id: m.id, name: who.get(m.user_id) ?? 'Colleague', company: m.company_id ? (co.get(m.company_id)?.name as string) ?? '' : 'Whole group', role: m.role }));
  return { currency, me, companies: companies.map((c) => ({ id: c.id as string, name: c.name as string, accent: c.accent as string })), departments: (deps ?? []).filter((d) => !companyId || d.company_id === companyId).map((d) => ({ id: d.id as string, name: d.name as string, companyId: d.company_id as string })), requests, reviews, budgets, allocs, renewals, members, one };
}
