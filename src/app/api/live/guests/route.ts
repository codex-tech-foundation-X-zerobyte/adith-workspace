import { createHash, randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { AccessToken, RoomServiceClient, TrackType } from 'livekit-server-sdk';
import { asHq } from '@/lib/liveHq';
import { getBroadcast, livekitEnv, LIVE_ROOM } from '@/lib/platformLive';
import { publicClient } from '@/lib/supabase/server';

// Multi-guest mode: HQ manager creates an invite link, guest requests to
// join (camera optional), manager approves/mutes/removes. Approved guests
// publish camera+mic to the same LiveKit room; public player, programme
// output and YouTube egress all render the guest grid realtime.
export const dynamic = 'force-dynamic';
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { 'cache-control': 'no-store' } });
const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export async function GET() {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'HQ only.' }, 403);
  const { data } = await ctx.supabase.from('live_guests')
    .select('id, name, avatar_url, status, created_at')
    .in('status', ['invited', 'pending', 'approved', 'active'])
    .order('created_at', { ascending: false }).limit(30);
  return json({ ok: true, guests: data ?? [] });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { action?: string; token?: string; name?: string; avatarUrl?: string };
  if (b.action === 'create') {
    const ctx = await asHq();
    if (!ctx) return json({ ok: false, error: 'Only the HQ broadcast manager can invite guests.' }, 403);
    const token = randomBytes(24).toString('base64url');
    const { error } = await ctx.supabase.from('live_guests').insert({ token_hash: hash(token) });
    if (error) return json({ ok: false, error: 'Could not create the invite.' }, 500);
    return json({ ok: true, invitePath: `/live/join?t=${token}` });
  }
  if (!b.token || b.token.length < 16) return json({ ok: false, error: 'This invite link is not valid.' }, 400);
  const h = hash(b.token);
  if (b.action === 'request') {
    const { data, error } = await publicClient().rpc('live_guest_request', {
      p_hash: h, p_name: (b.name ?? '').slice(0, 60), p_avatar: (b.avatarUrl ?? '').slice(0, 500),
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) return json({ ok: false, error: 'This invite link is not valid or has been removed.' }, 404);
    return json({ ok: true, status: row.status, name: row.name });
  }
  if (b.action === 'status' || b.action === 'token') {
    const { data, error } = await publicClient().rpc('live_guest_status', { p_hash: h });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) return json({ ok: false, error: 'This invite link is not valid or has been removed.' }, 404);
    if (b.action === 'status') return json({ ok: true, status: row.status, name: row.name });
    if (row.status !== 'approved' && row.status !== 'active')
      return json({ ok: false, status: row.status, error: row.status === 'pending' ? 'Waiting for the host to approve you.' : 'You are not approved to join this livestream.' }, 403);
    const bc = await getBroadcast();
    if (!bc.live) return json({ ok: false, error: 'ADITH is not live yet. Keep this page open and join when the host starts.' }, 409);
    const lk = livekitEnv();
    if (!lk) return json({ ok: false, error: 'Live is not set up on the server yet.' }, 503);
    const at = new AccessToken(lk.key, lk.secret, {
      identity: `guest-${row.id}`, name: row.name || 'Guest', ttl: '3h',
      metadata: JSON.stringify({ guest: true, avatar: row.avatar_url ?? null }),
    });
    at.addGrant({ roomJoin: true, room: LIVE_ROOM, canPublish: true, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: true });
    return json({ ok: true, token: await at.toJwt(), url: lk.url, name: row.name });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}

export async function PATCH(req: Request) {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'Only the HQ broadcast manager can manage guests.' }, 403);
  const b = await req.json().catch(() => ({})) as { action?: string; id?: string };
  if (!b.id || !/^[0-9a-f-]{36}$/i.test(b.id)) return json({ ok: false, error: 'Guest not found.' }, 400);
  const lk = livekitEnv();
  const roomSvc = lk ? new RoomServiceClient(lk.http, lk.key, lk.secret) : null;
  if (b.action === 'approve' || b.action === 'reject' || b.action === 'remove') {
    const status = b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : 'removed';
    const { error } = await ctx.supabase.from('live_guests')
      .update({ status, updated_at: new Date().toISOString() }).eq('id', b.id);
    if (error) return json({ ok: false, error: 'Could not update the guest.' }, 500);
    if (b.action === 'remove' && roomSvc) {
      try { await roomSvc.removeParticipant(LIVE_ROOM, `guest-${b.id}`); } catch { /* not in room */ }
    }
    return json({ ok: true, status });
  }
  if (b.action === 'mute' || b.action === 'unmute') {
    if (!roomSvc) return json({ ok: false, error: 'LiveKit is not set up.' }, 503);
    try {
      const parts = await roomSvc.listParticipants(LIVE_ROOM);
      const guest = parts.find((p) => p.identity === `guest-${b.id}`);
      if (!guest) return json({ ok: false, error: 'Guest is not in the live room yet.' }, 409);
      for (const t of guest.tracks) {
        if (t.type === TrackType.AUDIO) await roomSvc.mutePublishedTrack(LIVE_ROOM, guest.identity, t.sid, b.action === 'mute');
      }
      return json({ ok: true });
    } catch { return json({ ok: false, error: 'Could not change guest mic.' }, 502); }
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
