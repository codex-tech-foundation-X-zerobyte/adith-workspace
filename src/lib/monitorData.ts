import { createClient } from '@/lib/supabase/server';

export type Health = 'healthy' | 'degraded' | 'critical' | 'down' | 'nodata' | 'paused';
export type MProject = { id: string; companyId: string; company: string; accent: string; name: string; kind: string; interval: number; threshold: number; paused: boolean; createdAt: string; lastSeen: string | null; latency: number | null; health: Health; spark: number[]; url: string | null; lastChecked: string | null; up24: number | null; up30: number | null; keys: { id: string; prefix: string; created_at: string; revoked_at: string | null }[] };
export type MIncident = { id: string; projectId: string; project: string; company: string; accent: string; title: string; severity: 'critical' | 'high' | 'medium' | 'low'; status: string; source: string; rootCause: string | null; openedAt: string; ackAt: string | null; resolvedAt: string | null; level: number };
export type UptimeDay = { day: string; pct: number | null };

const OPEN = new Set(['open', 'acknowledged', 'investigating', 'fixing', 'monitoring']);

// Everything on the Super monitor, worked out from what projects have reported.
export async function monitorData(companyId?: string | null) {
  const supabase = await createClient();
  await supabase.rpc('monitor_sweep'); // opens "no signal" incidents, closes recovered ones, escalates unacknowledged ones
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const [psR, cosR, hrR, incR, keysR, chkR] = await Promise.all([
    (companyId === undefined ? supabase.from('monitor_projects').select('id, company_id, name, kind, interval_minutes, error_threshold, paused, last_seen_at, latency_ms, created_at, url, last_checked_at') : companyId === null ? supabase.from('monitor_projects').select('id, company_id, name, kind, interval_minutes, error_threshold, paused, last_seen_at, latency_ms, created_at, url, last_checked_at').is('company_id', null) : supabase.from('monitor_projects').select('id, company_id, name, kind, interval_minutes, error_threshold, paused, last_seen_at, latency_ms, created_at, url, last_checked_at').eq('company_id', companyId)).order('name').limit(200),
    supabase.from('companies').select('id, name, accent'),
    supabase.from('monitor_hourly').select('project_id, hour, heartbeats, latency_sum, latency_n').gte('hour', since).limit(100000),
    supabase.from('monitor_incidents').select('id, project_id, title, severity, status, source, root_cause, opened_at, acknowledged_at, resolved_at, escalation_level').order('opened_at', { ascending: false }).limit(120),
    supabase.from('monitor_keys').select('id, project_id, prefix, created_at, revoked_at').limit(500),
    supabase.from('monitor_checks').select('project_id, checked_at, ok').gte('checked_at', new Date(Date.now() - 30 * 86400000).toISOString()).limit(100000),
  ]);
  // Never fail silently into an empty monitor: a query error must be
  // visible in the server logs, not look like "no projects".
  for (const [label, r] of [['monitor_projects', psR], ['companies', cosR], ['monitor_hourly', hrR], ['monitor_incidents', incR], ['monitor_keys', keysR], ['monitor_checks', chkR]] as const)
    if (r.error) console.error(`monitorData ${label} failed:`, r.error.message);
  const ps = psR.data, cos = cosR.data, hr = hrR.data, inc = incR.data, keys = keysR.data, chk = chkR.data;
  const co = new Map((cos ?? []).map((c) => [c.id as string, c]));
  const now = Date.now();
  const rank: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };
  const open = (inc ?? []).filter((i) => OPEN.has(i.status));
  // share of checks that passed in the window (only projects with an address are checked; null when there is nothing yet)
  const pct = (id: string, ms: number) => { const mine = (chk ?? []).filter((c) => c.project_id === id && now - new Date(c.checked_at as string).getTime() <= ms); return mine.length ? mine.filter((c) => c.ok).length / mine.length : null; };
  const projects: MProject[] = (ps ?? []).map((p) => {
    const mine = open.filter((i) => i.project_id === p.id), worst = mine.reduce((m, i) => Math.max(m, rank[i.severity] ?? 0), -1);
    const last = p.last_seen_at ? new Date(p.last_seen_at).getTime() : null;
    const health: Health = p.paused ? 'paused' : last === null ? 'nodata' : now - last > p.interval_minutes * 3 * 60000 ? 'down' : worst >= 3 ? 'critical' : worst >= 1 ? 'degraded' : 'healthy';
    const byHour = new Map<number, number>();
    for (const h of (hr ?? []).filter((x) => x.project_id === p.id)) if (h.latency_n > 0) byHour.set(new Date(h.hour).getTime(), Math.round(Number(h.latency_sum) / h.latency_n));
    const spark = Array.from({ length: 24 }, (_, i) => byHour.get(Math.floor((now - (23 - i) * 3600000) / 3600000) * 3600000) ?? 0);
    const c = co.get(p.company_id as string);
    return { id: p.id, companyId: p.company_id, company: (c?.name as string) ?? 'ADITH HQ', accent: (c?.accent as string) ?? 'var(--ac)', name: p.name, kind: p.kind, interval: p.interval_minutes, threshold: p.error_threshold, paused: p.paused, createdAt: p.created_at, lastSeen: p.last_seen_at, latency: p.latency_ms, health, spark, url: p.url ?? null, lastChecked: p.last_checked_at ?? null, up24: pct(p.id, 86400000), up30: pct(p.id, 30 * 86400000), keys: (keys ?? []).filter((k) => k.project_id === p.id) };
  });
  const byId = new Map(projects.map((p) => [p.id, p]));
  const incidents: MIncident[] = (inc ?? []).flatMap((i) => { const p = byId.get(i.project_id as string); return p ? [{ id: i.id, projectId: p.id, project: p.name, company: p.company, accent: p.accent, title: i.title, severity: i.severity, status: i.status, source: i.source, rootCause: i.root_cause, openedAt: i.opened_at, ackAt: i.acknowledged_at, resolvedAt: i.resolved_at, level: i.escalation_level }] : []; });
  // 90 days of uptime: heartbeats received against the heartbeats expected from projects that existed and were not paused
  const hb = new Map<string, number>();
  for (const h of hr ?? []) hb.set(String(h.hour).slice(0, 10), (hb.get(String(h.hour).slice(0, 10)) ?? 0) + Number(h.heartbeats));
  const uptime: UptimeDay[] = Array.from({ length: 90 }, (_, i) => {
    const key = new Date(now - (89 - i) * 86400000).toISOString().slice(0, 10), end = new Date(key + 'T23:59:59Z').getTime();
    const expected = projects.filter((p) => !p.paused && new Date(p.createdAt).getTime() <= end).reduce((n, p) => n + 1440 / p.interval, 0);
    return { day: key, pct: expected ? Math.min(1, (hb.get(key) ?? 0) / expected) : null };
  });
  return { projects, incidents, uptime };
}
