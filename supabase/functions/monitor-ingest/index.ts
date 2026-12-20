// Receives events from a registered project. Deploy with: npx supabase functions deploy monitor-ingest --no-verify-jwt
// Send: POST with header x-monitor-key: mk_... and body { "events": [ ... ] } (up to 50 per call). Event types:
//   heartbeat | error | latency | log   { type, message?, fatal?, latency_ms? }
//   revenue   { type, amount_kobo, refund?, new_subscriber?, churned?, active_subscribers? }   (naira x 100; amounts only, never customer details)
//   visitor   { type, visits?, unique?, active_users?, page?, source? }   (visits/unique are counts since your last report)
//   signup    { type, count?, paying? }
//   security  { type, kind: failed_login|rate_limit|bot|admin_action|key_use|other, count?, note? }
//   infra     { type, db_bytes?, db_limit_bytes?, storage_bytes?, storage_limit_bytes?, bandwidth_bytes?, bandwidth_limit_bytes?, jobs?: [{name, ok, last_ok}], deps?: [{name, version, latest}] }
// Any event may carry an "id" (up to 64 characters): an event with an id that was already received is ignored, so retries are safe.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-monitor-key', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const hex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('');
// Text is cleaned before it is stored: no email addresses, tokens, long numbers or query strings.
const redact = (s: string) => s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/\b(bearer|token|key|secret|password)\s*[=:]?\s*\S+/gi, '$1 [hidden]')
  .replace(/\b[0-9a-f]{16,}\b/gi, '[id]').replace(/\b\d{6,}\b/g, '[number]').replace(/\?[^\s]*/g, '?[hidden]').slice(0, 300);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const key = req.headers.get('x-monitor-key') ?? '';
  if (!/^mk_[A-Za-z0-9_-]{20,80}$/.test(key)) return json({ error: 'Missing or invalid key' }, 401);
  const raw = await req.text();
  if (raw.length > 64_000) return json({ error: 'Too large' }, 413);
  let body: { events?: unknown };
  try { body = JSON.parse(raw); } catch { return json({ error: 'Bad JSON' }, 400); }
  const list = Array.isArray(body.events) ? body.events.slice(0, 50) : [];
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: k } = await admin.from('monitor_keys').select('project_id').eq('token_hash', await hex(key)).is('revoked_at', null).maybeSingle();
  if (!k) return json({ error: 'Missing or invalid key' }, 401);
  const BASIC = ['heartbeat', 'error', 'latency', 'log'], METRIC = ['revenue', 'visitor', 'signup', 'security', 'infra'];
  const objs = list.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && !Array.isArray(e));
  const basic = await Promise.all(objs.filter((e) => !METRIC.includes(String(e.type))).map(async (e) => {
    const type = BASIC.includes(String(e.type)) ? String(e.type) : 'log';
    const message = redact(String(e.message ?? '')), lat = Number(e.latency_ms);
    return { type, message, fatal: e.fatal === true, latency_ms: Number.isFinite(lat) && lat >= 0 && lat < 600000 ? Math.round(lat) : null, fingerprint: (await hex(type + message.slice(0, 120))).slice(0, 32) };
  }));
  // Only known fields go through, so nothing else a project sends can be stored. The database validates every value again.
  const pick = (e: Record<string, unknown>, keys: string[]) => { const o: Record<string, unknown> = { type: e.type }; if (typeof e.id === 'string') o.id = e.id; for (const k of keys) if (k in e) o[k] = e[k]; return o; };
  const FIELDS: Record<string, string[]> = {
    revenue: ['amount_kobo', 'refund', 'new_subscriber', 'churned', 'active_subscribers'], visitor: ['visits', 'unique', 'active_users', 'page', 'source'], signup: ['count', 'paying'],
    security: ['kind', 'count', 'note'], infra: ['db_bytes', 'db_limit_bytes', 'storage_bytes', 'storage_limit_bytes', 'bandwidth_bytes', 'bandwidth_limit_bytes', 'jobs', 'deps'],
  };
  const metrics = objs.filter((e) => METRIC.includes(String(e.type))).map((e) => { const o = pick(e, FIELDS[String(e.type)]); if (typeof o.note === 'string') o.note = redact(o.note).slice(0, 200); return o; });
  if (basic.length === 0 && metrics.length === 0) return json({ ok: true, count: 0 });
  let count = 0, failed = false;
  if (basic.length) { const { data, error } = await admin.rpc('monitor_ingest', { p_project: k.project_id, p_events: basic }); if (error) failed = true; else count += Number(data) || 0; }
  if (metrics.length) { const { data, error } = await admin.rpc('monitor_ingest_metrics', { p_project: k.project_id, p_events: metrics }); if (error) failed = true; else count += Number(data) || 0; }
  return failed ? json({ error: 'Could not record events' }, 500) : json({ ok: true, count });
});
