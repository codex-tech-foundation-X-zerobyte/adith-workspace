import { createClient } from '@/lib/supabase/server';

export const REPORTS = {
  tasks: { name: 'Task completion', table: 'tasks', date: 'created_at', status: 'status', done: (s: string) => s === 'done', note: 'Tasks created per month; done share by company.' },
  approvals: { name: 'Approvals', table: 'approvals', date: 'created_at', status: 'status', done: (s: string) => s !== 'pending', note: 'Approval requests per month; share already decided.' },
  requests: { name: 'Client requests', table: 'client_requests', date: 'created_at', status: 'status', done: (s: string) => s === 'closed', note: 'Client requests per month; share closed.' },
  meetings: { name: 'Meetings', table: 'meetings', date: 'starts_at', status: 'starts_at', done: (s: string) => new Date(s).getTime() < Date.now(), note: 'Meetings per month; share already held.' },
} as const;
export type ReportKey = keyof typeof REPORTS;
export const reportKey = (r?: string): ReportKey => (r && r in REPORTS ? (r as ReportKey) : 'tasks');

// Twelve months of counts plus a per-company table, from the live data. Row security decides what the caller can count.
export async function reportData(key: ReportKey) {
  const def = REPORTS[key], supabase = await createClient();
  const from = new Date(); from.setUTCDate(1); from.setUTCMonth(from.getUTCMonth() - 11); from.setUTCHours(0, 0, 0, 0);
  const [{ data: rows }, { data: cos }] = await Promise.all([
    supabase.from(def.table).select(`company_id, ${def.date}, ${def.status}`).gte(def.date, from.toISOString()).limit(20000),
    supabase.from('companies').select('id, name, accent').order('name'),
  ]);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1)); return { key: d.toISOString().slice(0, 7), label: new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(d), n: 0 }; });
  const by = new Map<string, { name: string; accent: string; total: number; done: number }>((cos ?? []).map((c) => [c.id as string, { name: c.name as string, accent: c.accent as string, total: 0, done: 0 }]));
  for (const r of (rows ?? []) as unknown as Record<string, string>[]) {
    const m = months.find((x) => x.key === String(r[def.date]).slice(0, 7)); if (m) m.n++;
    const c = by.get(r.company_id); if (c) { c.total++; if (def.done(String(r[def.status]))) c.done++; }
  }
  return { def, months, companies: Array.from(by.values()), total: months.reduce((n, m) => n + m.n, 0) };
}
