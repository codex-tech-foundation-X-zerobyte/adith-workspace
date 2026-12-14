import { adminClient } from '@/lib/supabase/admin';
import { fail, json, sha256 } from '@/lib/console-server';

export const dynamic = 'force-dynamic';

// ADITH API (beta): record usage events with an API key from the console.
// POST /api/v1/events  Authorization: Bearer adith_test_... / adith_live_...
// Body: { event: "user.signed_in", user_ref: "your-user-id", metadata?: {} }
// MAU metering counts distinct user_ref values on *.signed_in events per month.
export async function POST(req: Request) {
  try {
    const auth = req.headers.get('authorization') || '';
    const plain = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!plain.startsWith('adith_')) return fail(new Error('Send your ADITH API key as a Bearer token.'), 401);
    const db = adminClient();
    const { data: key } = await db.from('dev_api_keys')
      .select('id,app_id,environment,scopes,status').eq('key_hash', sha256(plain)).maybeSingle();
    if (!key || key.status !== 'active') return fail(new Error('API key is invalid or revoked.'), 401);
    if (!(key.scopes as string[]).includes('events:write')) return fail(new Error('This key does not have the events:write scope.'), 403);
    const { data: app } = await db.from('dev_apps').select('id,status').eq('id', key.app_id).maybeSingle();
    if (!app || app.status !== 'active') return fail(new Error('App is disabled.'), 403);
    const b = await req.json().catch(() => ({})) as Record<string, unknown>;
    const event = typeof b.event === 'string' ? b.event.trim() : '';
    if (!event || event.length > 80) return fail(new Error('Send an event name, e.g. user.signed_in.'));
    const { error } = await db.from('dev_usage_events').insert({
      app_id: key.app_id, event,
      user_ref: typeof b.user_ref === 'string' ? b.user_ref.slice(0, 200) : null,
      environment: key.environment,
      metadata: (b.metadata && typeof b.metadata === 'object') ? b.metadata : {},
    });
    if (error) throw new Error(error.message);
    await db.from('dev_api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', key.id);
    return json({ ok: true, event, environment: key.environment });
  } catch (e) { return fail(e); }
}

export async function GET() {
  return json({
    service: 'ADITH API', beta: true,
    endpoints: [
      { method: 'POST', path: '/api/v1/events', auth: 'Bearer API key (events:write)', body: { event: 'user.signed_in', user_ref: 'your-user-id' } },
    ],
    docs: '/docs/api',
  });
}
