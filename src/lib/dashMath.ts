// Pure helpers for the Super dashboard: money, ranges, and the plain-language read of a project's response times.
// No network and no React, so they can be tested on their own (tools/tests/dash-math.mts).

/** Kobo (naira x 100) as naira with a proper symbol. Whole naira unless there are kobo left over. 123456789 -> ₦1,234,567.89 */
export function naira(kobo: number | null | undefined): string {
  if (kobo == null || !Number.isFinite(kobo)) return '–';
  const neg = kobo < 0, abs = Math.abs(Math.round(kobo)), whole = Math.floor(abs / 100), cents = abs % 100;
  const w = whole.toLocaleString('en-NG');
  return `${neg ? '-' : ''}₦${w}${cents ? '.' + String(cents).padStart(2, '0') : ''}`;
}

/** Short naira for tight spaces: ₦1.2M, ₦45K, ₦900 */
export function nairaShort(kobo: number): string {
  const n = Math.abs(kobo) / 100, s = kobo < 0 ? '-' : '';
  if (n >= 1e9) return `${s}₦${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1e6) return `${s}₦${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${s}₦${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return `${s}₦${Math.round(n)}`;
}

export const pctText = (r: number | null | undefined, digits = 2): string => (r == null ? '–' : r >= 1 ? '100%' : `${(r * 100).toFixed(digits).replace(/\.?0+$/, '')}%`);

export const bytesText = (b: number | null | undefined): string => {
  if (b == null) return '–';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let v = b, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
};

export const minutesText = (m: number): string => (m < 1 ? 'none' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`);

export type Range = '24h' | '7d' | '30d';
export const RANGES: Record<Range, { hours: number; bucket: 1 | 6 | 24; days: number; label: string }> = {
  '24h': { hours: 24, bucket: 1, days: 1, label: 'Last 24 hours' },
  '7d': { hours: 168, bucket: 1, days: 7, label: 'Last 7 days' },
  '30d': { hours: 720, bucket: 6, days: 30, label: 'Last 30 days' },
};
export const asRange = (v: string | undefined): Range => (v === '7d' || v === '30d' ? v : '24h');

export type Bucket = { bucket: string; avg_ms: number | null; p95_ms: number | null; max_ms: number | null; ok_n: number; failed_n: number };

/** Buckets that are clearly slower than the rest: more than 2x the median and at least 300 ms over it. Failed buckets are not spikes (they are outages). */
export function spikes(b: Bucket[]): Bucket[] {
  const v = b.filter((x) => x.avg_ms != null).map((x) => x.avg_ms as number).sort((a, c) => a - c);
  if (v.length < 4) return [];
  const med = v[Math.floor(v.length / 2)];
  return b.filter((x) => x.avg_ms != null && x.avg_ms > med * 2 && x.avg_ms - med >= 300);
}

export type Summary = { checks_24h: number; up_24h: number | null; up_7d: number | null; up_30d: number | null; avg_ms: number | null; p95_ms: number | null; avg_prev_ms: number | null; downtime_min_30d: number };

const lagosHour = (iso: string) => new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: true, timeZone: 'Africa/Lagos' }).format(new Date(iso)).replace(' ', '').toLowerCase();

/** The plain-language read: numbers first, then one line of verdict. The verdict follows the LATEST check:
    a site that is answering now is healthy even if earlier checks in the last day failed (those stay in the
    uptime numbers and are mentioned as history, not as the current state). */
export function analyse(s: Summary | null, hourly: Bucket[], latest?: { ok: boolean } | null): { lines: string[]; verdict: string; tone: 'good' | 'warn' | 'bad' | 'none' } {
  if (!s || s.checks_24h === 0) return { lines: [], verdict: 'No checks yet. Add a website address in Setup and the first result appears within five minutes.', tone: 'none' };
  const lines: string[] = [];
  const sp = spikes(hourly), failed = hourly.reduce((n, b) => n + b.failed_n, 0);
  if (s.avg_ms != null) lines.push(`Average response ${s.avg_ms} ms${s.p95_ms != null ? `, and 19 in 20 requests finished within ${s.p95_ms} ms` : ''}.`);
  const withMs = hourly.filter((b) => b.avg_ms != null);
  if (withMs.length) { const slow = withMs.reduce((m, b) => ((b.avg_ms as number) > (m.avg_ms as number) ? b : m)); lines.push(`Slowest hour: ${lagosHour(slow.bucket)} (${slow.avg_ms} ms).`); }
  if (s.avg_ms != null && s.avg_prev_ms != null && s.avg_prev_ms > 0) {
    const d = (s.avg_ms - s.avg_prev_ms) / s.avg_prev_ms;
    lines.push(Math.abs(d) < 0.1 ? 'About the same speed as the day before.' : d < 0 ? `${Math.round(-d * 100)}% faster than the day before.` : `${Math.round(d * 100)}% slower than the day before.`);
  }
  const up = s.up_24h ?? 1;
  let verdict: string, tone: 'good' | 'warn' | 'bad';
  if (latest && !latest.ok) { verdict = `Down: the latest check failed${failed > 1 ? ` (${failed} failed checks in the last day)` : ''}.`; tone = 'bad'; }
  else if (latest?.ok) {
    if (failed > 0) lines.push(`${failed} earlier check${failed === 1 ? '' : 's'} failed in the last day, but the latest check passed — it has recovered.`);
    if (sp.length > 2 || (s.p95_ms != null && s.p95_ms > 2500)) { verdict = `Healthy now, but response times are uneven (${sp.length} spikes).`; tone = 'warn'; }
    else if (sp.length > 0) { verdict = `Healthy now, ${sp.length === 1 ? 'one brief spike' : sp.length + ' brief spikes'} in the last day.`; tone = 'good'; }
    else { verdict = 'Healthy: the latest check passed, fast and steady.'; tone = 'good'; }
    return { lines, verdict, tone };
  }
  else if (up < 0.95) { verdict = `Not healthy: ${failed} failed check${failed === 1 ? '' : 's'} in the last day.`; tone = 'bad'; }
  else if (failed > 0 || sp.length > 2 || (s.p95_ms != null && s.p95_ms > 2500)) { verdict = failed > 0 ? `Mostly healthy, with ${failed} failed check${failed === 1 ? '' : 's'}.` : `Mostly healthy, but response times are uneven (${sp.length} spikes).`; tone = 'warn'; }
  else if (sp.length > 0) { verdict = `Healthy, ${sp.length === 1 ? 'one brief spike' : sp.length + ' brief spikes'}${sp.length <= 2 ? ' at ' + sp.map((b) => lagosHour(b.bucket)).join(' and ') : ''}.`; tone = 'good'; }
  else { verdict = 'Healthy: fast and steady, no spikes.'; tone = 'good'; }
  return { lines, verdict, tone };
}

/** Today / this week (Mon-Sun) / this month, from daily rows. `today` is a Lagos day, YYYY-MM-DD. */
export function sumPeriods<T extends { day: string }>(rows: T[], today: string, pick: (r: T) => number): { today: number; week: number; month: number } {
  const [y, m, d] = today.split('-').map(Number), t = Date.UTC(y, m - 1, d), dow = (new Date(t).getUTCDay() + 6) % 7;
  const weekStart = new Date(t - dow * 86400000).toISOString().slice(0, 10), monthStart = `${today.slice(0, 7)}-01`;
  let a = 0, w = 0, mo = 0;
  for (const r of rows) { const v = pick(r); if (r.day === today) a += v; if (r.day >= weekStart && r.day <= today) w += v; if (r.day >= monthStart && r.day <= today) mo += v; }
  return { today: a, week: w, month: mo };
}

/** Lagos calendar day, YYYY-MM-DD. */
export const lagosDay = (at: Date | number = Date.now()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

export const lagosTime = (iso: string): string => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }).format(new Date(iso));
