import { NextResponse } from 'next/server';
import { AccessToken, EgressClient, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { createClient } from '@/lib/supabase/server';
import { getBroadcast, livekitEnv, LIVE_ROOM, type LiveScene } from '@/lib/platformLive';

// Platform broadcast control + tokens.
// POST {action:'host-token'|'start'|'end'|'scene', title?, scene?} — HQ only.
// GET — public viewer token, subscribe-only, only while actually live.
export const dynamic = 'force-dynamic';
const SCENES: LiveScene[] = ['camera', 'camera2', 'screen', 'camera-screen'];
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { 'cache-control': 'no-store' } });

async function asHq() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: hq } = await supabase.rpc('is_hq');
  if (!hq) return null;
  const { data: prof } = await supabase.from('profiles').select('full_name, avatar_url').eq('id', user.id).maybeSingle();
  return { supabase, user, name: prof?.full_name?.trim() || 'ADITH host', avatar: (prof?.avatar_url as string | null) ?? null };
}

export async function POST(req: Request) {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'Only the HQ broadcast team can control the livestream.' }, 403);
  const body = await req.json().catch(() => ({})) as { action?: string; title?: string; scene?: string };
  const lk = livekitEnv();

  if (body.action === 'host-token') {
    if (!lk) return json({ ok: false, error: 'LiveKit is not set up on the server yet (LIVEKIT_URL / API key / secret).' }, 503);
    try { await new RoomServiceClient(lk.http, lk.key, lk.secret).createRoom({ name: LIVE_ROOM, maxParticipants: 500, emptyTimeout: 120, departureTimeout: 20 }); } catch { /* exists */ }
    const at = new AccessToken(lk.key, lk.secret, { identity: `host-${ctx.user.id}`, name: ctx.name, ttl: '6h', metadata: JSON.stringify({ host: true, avatar: ctx.avatar }) });
    at.addGrant({ roomJoin: true, room: LIVE_ROOM, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true,
      canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] });
    return json({ ok: true, token: await at.toJwt(), url: lk.url });
  }

  if (body.action === 'start' || body.action === 'end' || body.action === 'scene') {
    const scene = SCENES.includes(body.scene as LiveScene) ? (body.scene as LiveScene) : undefined;
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.action === 'start') {
      patch.status = 'live'; patch.host_id = ctx.user.id; patch.started_at = new Date().toISOString();
      if (body.title?.trim()) patch.title = body.title.trim().slice(0, 160);
      if (scene) patch.scene = scene;
    } else if (body.action === 'end') {
      patch.status = 'offline'; patch.started_at = null;
    } else {
      if (!scene) return json({ ok: false, error: 'Unknown scene.' }, 400);
      patch.scene = scene;
      if (body.title?.trim()) patch.title = body.title.trim().slice(0, 160);
    }
    const { error } = await ctx.supabase.from('live_broadcast').update(patch).eq('id', 1);
    if (error) return json({ ok: false, error: 'Could not update the broadcast. Try again.' }, 500);
    if (body.action === 'end' && lk) {
      // Stop the YouTube mirror egress with the broadcast.
      try {
        const { data: st } = await ctx.supabase.from('live_broadcast').select('youtube_egress_id').eq('id', 1).maybeSingle();
        if (st?.youtube_egress_id) {
          await new EgressClient(lk.http, lk.key, lk.secret).stopEgress(st.youtube_egress_id as string).catch(() => {});
          await ctx.supabase.from('live_broadcast').update({ youtube_egress_id: null, youtube_mirror_started_at: null }).eq('id', 1);
        }
      } catch { /* mirror already ended */ }
      try { await new RoomServiceClient(lk.http, lk.key, lk.secret).deleteRoom(LIVE_ROOM); } catch { /* empty */ }
    }
    if (body.action === 'scene' && scene) {
      // Auto clip marker on scene change (storage-light timestamp only).
      try {
        const bc = await getBroadcast();
        if (bc.live && bc.startedAt) {
          await ctx.supabase.from('live_clip_markers').insert({
            broadcast_started_at: bc.startedAt, title: `Scene: ${scene}`, scene, kind: 'scene',
            offset_seconds: Math.max(0, Math.floor((Date.now() - Date.parse(bc.startedAt)) / 1000)),
            created_by: ctx.user.id,
          });
        }
      } catch { /* markers table not migrated yet */ }
    }
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}

export async function GET() {
  const bc = await getBroadcast();
  if (!bc.live) return json({ ok: false, error: 'ADITH is not live right now.' }, 409);
  const lk = livekitEnv();
  if (!lk) return json({ ok: false, error: 'Live is not set up on the server yet.' }, 503);
  const at = new AccessToken(lk.key, lk.secret, { identity: `viewer-${crypto.randomUUID()}`, name: 'Viewer', ttl: '3h' });
  // Subscribe-only: public viewers can never publish camera, mic, screen or data.
  at.addGrant({ roomJoin: true, room: LIVE_ROOM, canPublish: false, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false });
  return json({ ok: true, token: await at.toJwt(), url: lk.url, title: bc.title, scene: bc.scene });
}
