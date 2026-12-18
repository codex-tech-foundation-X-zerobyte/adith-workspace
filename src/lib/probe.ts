import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { adminClient } from '@/lib/supabase/admin';

const TIMEOUT_MS = 10000, MAX_HOPS = 3, MAX_BODY = 300000;

// An address someone types into the monitor must be a public https site. Nothing that points back into our own network
// (localhost, private ranges, cloud metadata, internal names) is ever visited, and every redirect is checked the same way.
export function checkUrlShape(raw: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, reason: 'That is not a web address.' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'Use an address that starts with https://' };
  if (u.username || u.password) return { ok: false, reason: 'Remove the user name and password from the address.' };
  if (u.port && u.port !== '443') return { ok: false, reason: 'Only the standard https port is allowed.' };
  const h = u.hostname.toLowerCase();
  if (isIP(h.replace(/^\[|\]$/g, '')) || !h.includes('.') || /\.(local|internal|localhost|lan|home|corp)$/.test(h) || h === 'localhost') return { ok: false, reason: 'Use a public website name, not an IP address or an internal name.' };
  return { ok: true, url: u };
}

function privateAddress(ip: string): boolean {
  if (ip.includes(':')) { const v = ip.toLowerCase(); return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('::ffff:') ; }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

async function safeHost(host: string): Promise<string | null> {
  try { const all = await lookup(host, { all: true }); if (all.length === 0 || all.some((r) => privateAddress(r.address))) return 'That address resolves to a private network.'; return null; }
  catch { return 'The name did not resolve.'; }
}

export type ProbeResult = { ok: boolean; status: number | null; latency: number | null; error: string | null };

export async function probeOnce(raw: string, keyword?: string | null): Promise<ProbeResult> {
  const t0 = Date.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    let cur = raw;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const shape = checkUrlShape(cur);
      if (!shape.ok) return { ok: false, status: null, latency: null, error: shape.reason };
      const bad = await safeHost(shape.url.hostname);
      if (bad) return { ok: false, status: null, latency: null, error: bad };
      const res = await fetch(shape.url, { redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': 'ADITH-Monitor/1.0', accept: 'text/html,*/*' }, cache: 'no-store' });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { await res.body?.cancel(); cur = new URL(res.headers.get('location')!, shape.url).toString(); continue; }
      const latency = Date.now() - t0;
      if (res.status >= 400) { await res.body?.cancel(); return { ok: false, status: res.status, latency, error: `The site answered ${res.status}.` }; }
      if (keyword) {
        const text = (await res.text()).slice(0, MAX_BODY);
        if (!text.toLowerCase().includes(keyword.toLowerCase())) return { ok: false, status: res.status, latency, error: `The page loaded but did not contain "${keyword}".` };
      } else await res.body?.cancel();
      return { ok: true, status: res.status, latency, error: null };
    }
    return { ok: false, status: null, latency: null, error: 'Too many redirects.' };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { ok: false, status: null, latency: null, error: aborted ? 'No answer within 10 seconds.' : 'Could not connect.' };
  } finally { clearTimeout(timer); }
}

// Visits every project that is due (or all of them when forced) and stores each result. Five at a time.
export async function runDueProbes(force = false): Promise<{ checked: number; down: number }> {
  const db = adminClient();
  const { data } = await db.rpc('monitor_due', { p_force: force });
  const due = (data ?? []) as { id: string; url: string; keyword: string | null }[];
  let down = 0, i = 0;
  const worker = async () => {
    while (i < due.length) {
      const p = due[i++], r = await probeOnce(p.url, p.keyword);
      if (!r.ok) down++;
      await db.rpc('monitor_record_check', { p_project: p.id, p_ok: r.ok, p_status: r.status, p_latency: r.latency, p_error: r.error });
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, due.length) }, worker));
  return { checked: due.length, down };
}
