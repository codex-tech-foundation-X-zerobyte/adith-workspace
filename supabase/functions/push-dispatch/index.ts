// Delivers Web Push to people whose app is closed (Codex shape, adapted to ADITH tables).
// Called ONLY by the database (public.dispatch_push through pg_net) with a shared secret, so deploy
// with --no-verify-jwt: the secret header is the authentication.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...), PUSH_WEBHOOK_SECRET.
// Without them it answers 503 and nothing is sent; in-app notifications are unaffected.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { sendWebPush, validateVapid, type PushSubscriptionLike } from '../_shared/webpush.ts';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder(); const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
type Msg = { title: string; body: string; url: string; tag: string; kind: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const secret = (Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '').trim();
  const vapid = { publicKey: (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').trim(), privateKey: (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').trim(), subject: (Deno.env.get('VAPID_SUBJECT') ?? '').trim() };
  if (!secret || !vapid.publicKey || !vapid.privateKey || !vapid.subject) return json({ error: 'Push is not configured.' }, 503);
  const problem = validateVapid(vapid);
  if (problem) { console.error('push-dispatch: ' + problem); return json({ error: problem }, 503); }
  if (!safeEqual((req.headers.get('x-push-secret') ?? '').trim(), secret)) return json({ error: 'Forbidden' }, 403);

  let payload: { table?: string; record?: Record<string, unknown> };
  try { payload = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const claimed = payload.record;
  if (!claimed || typeof payload.table !== 'string') return json({ error: 'Bad request' }, 400);
  if (!['office_notifications', 'messages', 'direct_messages'].includes(payload.table)) return json({ ok: true, skipped: 'unsupported table' });
  const claimedId = String(claimed.id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(claimedId)) return json({ error: 'Bad request' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // Never trust the payload's contents: re-read the row the database actually
  // stored, so a captured/replayed call can only re-send a real, recent
  // notification — never arbitrary text to an arbitrary person.
  const { data: row } = await admin.from(payload.table).select('*').eq('id', claimedId).maybeSingle();
  if (!row) return json({ ok: true, skipped: 'no such record' });
  const record = row as Record<string, unknown>;
  const createdAt = Date.parse(String(record.created_at ?? ''));
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > 15 * 60 * 1000 || createdAt - Date.now() > 60 * 1000)
    return json({ ok: true, skipped: 'stale record' });
  const name = async (id: string) => {
    const { data } = await admin.from('profiles').select('full_name, email').eq('id', id).maybeSingle();
    return ((data?.full_name as string) || (data?.email as string) || 'A teammate').trim();
  };

  const targets = new Map<string, Msg>();
  let kind = 'general';
  try {
    if (payload.table === 'office_notifications') {
      kind = typeof record.kind === 'string' ? record.kind : 'general';
      targets.set(String(record.recipient_id), {
        title: String(record.title ?? 'ADITH Workspace'), body: String(record.body ?? ''),
        url: typeof record.href === 'string' && record.href ? record.href : '/hq/notifications',
        tag: `notif-${record.id}`, kind });
    } else if (payload.table === 'messages' || payload.table === 'direct_messages') {
      kind = 'chat';
      const author = String(record.author_id);
      const sender = await name(author);
      const body = String(record.body ?? '').slice(0, 180);
      let recipients: string[] = [];
      let url = '/hq/chat';
      if (payload.table === 'direct_messages') {
        const { data } = await admin.from('conversation_members').select('user_id').eq('conversation_id', record.conversation_id);
        recipients = (data ?? []).map((m) => m.user_id as string);
      } else {
        const { data: channel } = await admin.from('channels').select('name, company_id').eq('id', record.channel_id).maybeSingle();
        if (!channel) return json({ ok: true, skipped: 'no channel' });
        const { data: members } = await admin.from('memberships').select('user_id, company_id, role')
          .or(`company_id.eq.${channel.company_id},company_id.is.null`);
        recipients = [...new Set((members ?? [])
          .filter((m) => m.company_id === channel.company_id ? ['company_admin', 'manager', 'member'].includes(m.role as string) : ['group_owner', 'group_admin'].includes(m.role as string))
          .map((m) => m.user_id as string))].slice(0, 500);
        url = '/hq/chat';
        for (const id of recipients) if (id !== author) targets.set(id, { title: `${sender} in #${channel.name}`, body, url, tag: `chat-${record.channel_id}`, kind });
      }
      if (payload.table === 'direct_messages')
        for (const id of recipients) if (id !== author) targets.set(id, { title: sender, body, url, tag: `dm-${record.conversation_id}`, kind });
    } else {
      return json({ ok: true, skipped: 'unsupported table' });
    }

    if (targets.size === 0) return json({ ok: true, sent: 0 });
    const ids = [...targets.keys()];
    const [{ data: subs }, { data: prefs }] = await Promise.all([
      admin.from('push_subscriptions').select('id, user_id, subscription').in('user_id', ids),
      admin.from('notification_preferences').select('user_id, push, events').in('user_id', ids),
    ]);
    const prefsOf = new Map((prefs ?? []).map((p) => [p.user_id as string, p as { push?: boolean; events?: Record<string, { push?: boolean }> }]));
    const allowed = (id: string) => {
      if (kind === 'general' || kind === 'test') return true; // test = Samuel verifying delivery
      const p = prefsOf.get(id);
      if (!p) return true;
      return p.push !== false && p.events?.[kind]?.push !== false;
    };

    let sent = 0; const gone: string[] = [], delivered: string[] = [];
    await Promise.all((subs ?? []).map(async (s) => {
      const userId = s.user_id as string;
      if (!allowed(userId)) return;
      const msg = targets.get(userId);
      if (!msg) return;
      const result = await sendWebPush(s.subscription as PushSubscriptionLike, JSON.stringify(msg), vapid, { ttl: 60 * 60 * 24, urgency: 'normal' });
      if (result.ok) { sent++; delivered.push(s.id as string); }
      else if (result.status === 404 || result.status === 410) gone.push(s.id as string);
      else console.error(`push failed for ${kind}: status ${result.status} ${result.error ?? ''}`);
    }));
    if (gone.length) await admin.from('push_subscriptions').delete().in('id', gone);
    if (delivered.length) await admin.from('push_subscriptions').update({ last_success_at: new Date().toISOString() }).in('id', delivered);
    return json({ ok: true, sent, removed: gone.length });
  } catch (err) {
    console.error('push-dispatch failed:', err instanceof Error ? err.message : err);
    return json({ error: 'Dispatch failed' }, 500);
  }
});
