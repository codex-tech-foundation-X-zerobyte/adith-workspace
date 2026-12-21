import { createClient } from '@/lib/supabase/server';
import { lagosDay, RANGES, type Range, type Bucket, type Summary } from '@/lib/dashMath';

export type Signal = { project_id: string; kind: string; severity: 'critical' | 'high' | 'medium' | 'low'; detail: string };
export type DailyRow = { project_id: string; day: string; revenue_kobo: number; revenue_txn: number; refund_kobo: number; refund_txn: number; subs_new: number; subs_churned: number; subs_active: number | null; visits: number; unique_visitors: number; signups: number; paying_new: number; active_users: number | null; failed_logins: number; rate_limited: number; bot_hits: number };

const num = (v: unknown) => Number(v) || 0;

// The company rollup on the Super monitor home: what needs attention, and this month's money and traffic for every project the person can see.
export async function groupDash() {
  const sb = await createClient(), today = lagosDay(), monthStart = `${today.slice(0, 7)}-01`;
  const [sig, daily] = await Promise.all([
    sb.rpc('monitor_signals'),
    sb.from('monitor_daily').select('project_id, day, revenue_kobo, revenue_txn, visits, unique_visitors, signups, active_users, subs_active').gte('day', monthStart).limit(20000),
  ]);
  const rows = ((daily.data ?? []) as Record<string, unknown>[]).map((r) => ({ project_id: String(r.project_id), day: String(r.day), revenue_kobo: num(r.revenue_kobo), revenue_txn: num(r.revenue_txn), visits: num(r.visits), unique_visitors: num(r.unique_visitors), signups: num(r.signups), active_users: r.active_users == null ? null : num(r.active_users) }));
  return { today, signals: ((sig.data ?? []) as Signal[]), rows };
}

export type ProjectDetail = NonNullable<Awaited<ReturnType<typeof projectDetail>>>;

// Everything one project's detail page shows. The database answers only for projects the signed-in person may see.
export async function projectDetail(id: string, range: Range) {
  const sb = await createClient(), r = RANGES[range], today = lagosDay();
  const since30 = lagosDay(Date.now() - 30 * 86400000), since7 = lagosDay(Date.now() - 6 * 86400000);
  const { data: p } = await sb.from('monitor_projects').select('id, company_id, name, kind, url, keyword, interval_minutes, paused, last_seen_at, last_checked_at, latency_ms, ssl_expires_at, domain_expires_at, created_at').eq('id', id).maybeSingle();
  if (!p) return null;
  const [co, sum, pulse, hourly, days, daily, top, sec, infra, inc, errs, errHours, latest] = await Promise.all([
    sb.from('companies').select('name, accent').eq('id', p.company_id).maybeSingle(),
    sb.rpc('monitor_project_summary', { p_project: id }),
    sb.rpc('monitor_pulse', { p_project: id, p_hours: r.hours, p_bucket_hours: r.bucket }),
    range === '24h' ? Promise.resolve(null) : sb.rpc('monitor_pulse', { p_project: id, p_hours: 24, p_bucket_hours: 1 }),
    sb.rpc('monitor_status_days', { p_project: id, p_days: 30 }),
    sb.from('monitor_daily').select('*').eq('project_id', id).gte('day', since30).order('day'),
    sb.from('monitor_top').select('day, kind, name, hits').eq('project_id', id).gte('day', since7).limit(600),
    sb.from('monitor_security').select('id, at, kind, count, note').eq('project_id', id).order('at', { ascending: false }).limit(15),
    sb.from('monitor_infra').select('*').eq('project_id', id).maybeSingle(),
    sb.from('monitor_incidents').select('id, title, severity, status, source, root_cause, opened_at, resolved_at').eq('project_id', id).order('opened_at', { ascending: false }).limit(20),
    sb.from('monitor_error_groups').select('fingerprint, message, count, first_seen, last_seen').eq('project_id', id).order('last_seen', { ascending: false }).limit(10),
    sb.from('monitor_hourly').select('hour, errors').eq('project_id', id).gte('hour', new Date(Date.now() - 24 * 3600000).toISOString()).order('hour'),
    sb.from('monitor_checks').select('ok, checked_at, status_code, latency_ms, error').eq('project_id', id).order('checked_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const B = (d: unknown) => ((d ?? []) as { bucket: string; avg_ms: number | null; p95_ms: number | null; max_ms: number | null; ok_n: number; failed_n: number }[]) as Bucket[];
  const drows = ((daily.data ?? []) as Record<string, unknown>[]).map((x) => { const o: Record<string, unknown> = { ...x }; for (const k of Object.keys(o)) if (k !== 'project_id' && k !== 'day' && o[k] != null) o[k] = Number(o[k]); return o as unknown as DailyRow; });
  // top pages / sources: add up the last 7 days
  const agg = (kind: string) => { const m = new Map<string, number>(); for (const t of (top.data ?? []) as { kind: string; name: string; hits: number }[]) if (t.kind === kind) m.set(t.name, (m.get(t.name) ?? 0) + num(t.hits)); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8); };
  return {
    project: p as { id: string; company_id: string; name: string; kind: string; url: string | null; keyword: string | null; interval_minutes: number; paused: boolean; last_seen_at: string | null; last_checked_at: string | null; latency_ms: number | null; ssl_expires_at: string | null; domain_expires_at: string | null; created_at: string },
    company: (co.data ?? { name: '', accent: 'var(--ac)' }) as { name: string; accent: string },
    today, range, summary: (sum.data ?? null) as Summary | null,
    pulse: B(pulse.data), hourly24: B(range === '24h' ? pulse.data : hourly?.data),
    days: ((days.data ?? []) as { day: string; ok_n: number; failed_n: number }[]),
    daily: drows, topPages: agg('page'), topSources: agg('source'),
    security: ((sec.data ?? []) as { id: number; at: string; kind: string; count: number; note: string | null }[]),
    infra: (infra.data ?? null) as null | { updated_at: string; db_bytes: number | null; db_limit_bytes: number | null; storage_bytes: number | null; storage_limit_bytes: number | null; bandwidth_bytes: number | null; bandwidth_limit_bytes: number | null; jobs: { name: string; ok: boolean; last_ok: string | null }[]; deps: { name: string; version: string; latest: string }[] },
    incidents: ((inc.data ?? []) as { id: string; title: string; severity: string; status: string; source: string; root_cause: string | null; opened_at: string; resolved_at: string | null }[]),
    errors: ((errs.data ?? []) as { fingerprint: string; message: string; count: number; first_seen: string; last_seen: string }[]),
    errorHours: ((errHours.data ?? []) as { hour: string; errors: number }[]),
    latestCheck: (latest.data ?? null) as null | { ok: boolean; checked_at: string; status_code: number | null; latency_ms: number | null; error: string | null },
    today30: { since30, since7 },
  };
}
