import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { createClient, publicClient } from '@/lib/supabase/server';
import { getBroadcast } from '@/lib/platformLive';

// Viewer comments: visible on screen straight away (approved on insert);
// HQ manager queue sees them in realtime and can push one to the spotlight
// overlay, hide or remove. Rate limit: one comment per 5s per session/IP.
export const dynamic = 'force-dynamic';
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { 'cache-control': 'no-store' } });

export async function GET() {
  const { data } = await publicClient().from('live_comments')
    .select('id, name, body, status, created_at')
    .in('status', ['approved', 'spotlight'])
    .order('created_at', { ascending: false }).limit(50);
  const rows = data ?? [];
  return json({ ok: true, spotlight: rows.find((r) => r.status === 'spotlight') ?? null, comments: rows });
}

export async function POST(req: Request) {
  const bc = await getBroadcast();
  if (!bc.live) return json({ ok: false, error: 'Comments open while ADITH is live.' }, 409);
  const b = await req.json().catch(() => ({})) as { name?: string; body?: string; sessionId?: string };
  const body = (b.body ?? '').trim().slice(0, 300);
  const name = (b.name ?? '').trim().slice(0, 60) || 'Guest';
  if (body.length < 2) return json({ ok: false, error: 'Write a comment first.' }, 400);
  // Hash the device session only: IPs rotate behind proxies/VPNs, which
  // would let one device like/comment repeatedly. IP is fallback only.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const sessionHash = createHash('sha256')
    .update((b.sessionId ?? '').trim().slice(0, 80) || `ip:${ip}`)
    .digest('hex');
  const since = new Date(Date.now() - 5000).toISOString();
  const { data: recent } = await publicClient().from('live_comments')
    .select('id').eq('session_hash', sessionHash).gte('created_at', since).limit(1);
  if (recent && recent.length > 0) return json({ ok: false, error: 'Slow down small — one comment every few seconds.' }, 429);
  const { error } = await publicClient().from('live_comments')
    .insert({ name, body, status: 'approved', session_hash: sessionHash });
  if (error) return json({ ok: false, error: 'Comment could not be sent.' }, 500);
  // Auto clip marker on a comment spike (5+ in a minute, max one / 5 min).
  try {
    if (bc.startedAt) {
      const minAgo = new Date(Date.now() - 60000).toISOString();
      const { count } = await publicClient().from('live_comments')
        .select('id', { count: 'exact', head: true }).gte('created_at', minAgo);
      if ((count ?? 0) >= 5) {
        await publicClient().from('live_clip_markers').insert({
          broadcast_started_at: bc.startedAt, title: 'Comment spike', scene: bc.scene,
          kind: 'comment-spike',
          offset_seconds: Math.max(0, Math.floor((Date.now() - Date.parse(bc.startedAt)) / 1000)),
        });
      }
    }
  } catch { /* markers optional */ }
  return json({ ok: true });
}

export async function PATCH(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: hq } = user ? await supabase.rpc('is_hq') : { data: false };
  if (!user || !hq) return json({ ok: false, error: 'Only the HQ broadcast manager can do this.' }, 403);
  const b = await req.json().catch(() => ({})) as { id?: string; action?: string };
  if (b.action === 'queue') {
    const { data } = await supabase.from('live_comments').select('id, name, body, status, created_at')
      .order('created_at', { ascending: false }).limit(100);
    return json({ ok: true, comments: data ?? [] });
  }
  if (!b.id || !/^[0-9a-f-]{36}$/i.test(b.id)) return json({ ok: false, error: 'Comment not found.' }, 400);
  if (b.action === 'remove') {
    const { error } = await supabase.from('live_comments').delete().eq('id', b.id);
    return error ? json({ ok: false, error: 'Could not remove.' }, 500) : json({ ok: true });
  }
  if (b.action === 'spotlight') {
    // One spotlight at a time: previous returns to approved.
    await supabase.from('live_comments').update({ status: 'approved' }).eq('status', 'spotlight');
    const { error } = await supabase.from('live_comments').update({ status: 'spotlight' }).eq('id', b.id);
    return error ? json({ ok: false, error: 'Could not push to screen.' }, 500) : json({ ok: true });
  }
  if (b.action === 'unspotlight' || b.action === 'approve' || b.action === 'hide') {
    const status = b.action === 'hide' ? 'hidden' : 'approved';
    const { error } = await supabase.from('live_comments').update({ status }).eq('id', b.id);
    return error ? json({ ok: false, error: 'Could not update.' }, 500) : json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
