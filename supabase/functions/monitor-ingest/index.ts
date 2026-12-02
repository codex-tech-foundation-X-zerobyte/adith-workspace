// Receives events from a registered project. Deploy with: npx supabase functions deploy monitor-ingest --no-verify-jwt
// Send: POST with header x-monitor-key: mk_... and body { "events": [ { "type": "heartbeat" | "error" | "latency" | "log", "message": "...", "fatal": false, "latency_ms": 120 } ] }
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
  const events = await Promise.all(list.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object').map(async (e) => {
    const type = ['heartbeat', 'error', 'latency', 'log'].includes(String(e.type)) ? String(e.type) : 'log';
    const message = redact(String(e.message ?? '')), lat = Number(e.latency_ms);
    return { type, message, fatal: e.fatal === true, latency_ms: Number.isFinite(lat) && lat >= 0 && lat < 600000 ? Math.round(lat) : null, fingerprint: (await hex(type + message.slice(0, 120))).slice(0, 32) };
  }));
  if (events.length === 0) return json({ ok: true, count: 0 });
  const { data, error } = await admin.rpc('monitor_ingest', { p_project: k.project_id, p_events: events });
  return error ? json({ error: 'Could not record events' }, 500) : json({ ok: true, count: data });
});
