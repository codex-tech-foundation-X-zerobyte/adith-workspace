import { createClient } from '@/lib/supabase/server';
import type { CompanyLite } from '@/lib/access';

const ROLE: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group administrator', company_admin: 'Company administrator', manager: 'Manager', member: 'Team member' };

async function person(userId: string, email: string | null | undefined, companyId: string | null) {
  const supabase = await createClient();
  const [{ data: p }, { data: m }] = await Promise.all([
    supabase.from('profiles').select('full_name, avatar_url').eq('id', userId).maybeSingle(),
    companyId === null ? supabase.from('memberships').select('role').eq('user_id', userId).is('company_id', null).limit(1)
                       : supabase.from('memberships').select('role').eq('user_id', userId).eq('company_id', companyId).limit(1),
  ]);
  return { name: p?.full_name?.trim() || email || 'Colleague', avatarUrl: p?.avatar_url ?? null, role: ROLE[m?.[0]?.role ?? ''] ?? (companyId === null ? 'Group administrator' : 'Group administrator') };
}

export async function hqShellData(userId: string, email: string | null | undefined) {
  const supabase = await createClient();
  const [who, { count: pending }, { count: vendors }, { count: templates }, { data: m }] = await Promise.all([
    person(userId, email, null),
    supabase.from('approvals').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('vendors').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('templates').select('*', { count: 'exact', head: true }).eq('status', 'submitted'),
    supabase.rpc('hq_company_metrics'),
  ]);
  const rows = (m ?? []) as { tasks_done: number; tasks_open: number }[];
  const done = rows.reduce((s, r) => s + r.tasks_done, 0), open = rows.reduce((s, r) => s + r.tasks_open, 0);
  return { who, pending: pending ?? 0, market: (vendors ?? 0) + (templates ?? 0), pct: done + open ? Math.round((done / (done + open)) * 100) : 0, done, open };
}

export async function companyShellData(userId: string, email: string | null | undefined, company: CompanyLite) {
  const supabase = await createClient();
  const [who, { count: pending }, { count: requests }, { count: done }, { count: total }] = await Promise.all([
    person(userId, email, company.id),
    supabase.from('approvals').select('*', { count: 'exact', head: true }).eq('company_id', company.id).eq('status', 'pending'),
    supabase.from('client_requests').select('*', { count: 'exact', head: true }).eq('company_id', company.id).neq('status', 'closed'),
    supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('company_id', company.id).eq('status', 'done'),
    supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('company_id', company.id),
  ]);
  return { who, pending: pending ?? 0, requests: requests ?? 0, pct: total ? Math.round(((done ?? 0) / total) * 100) : 0, done: done ?? 0, total: total ?? 0 };
}
