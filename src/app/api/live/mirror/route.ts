import { NextResponse } from 'next/server';
import { EgressClient, EncodingOptionsPreset, StreamOutput, StreamProtocol } from 'livekit-server-sdk';
import { asHq } from '@/lib/liveHq';
import { getBroadcast, livekitEnv, LIVE_ROOM } from '@/lib/platformLive';

// YouTube mirror: LiveKit Room Composite Egress -> RTMP -> @ADITHtech.
// The stream key lives ONLY in the YOUTUBE_STREAM_KEY server env var
// (Samuel enters it in Vercel). It is never returned to the browser,
// stored in the database, or logged. Nothing starts without HQ pressing
// Start mirror here. Free LiveKit tier egress is about 60 minutes/month.
export const dynamic = 'force-dynamic';
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { 'cache-control': 'no-store' } });

async function mirrorState(supabase: Awaited<ReturnType<typeof asHq>> extends infer T ? (T extends { supabase: infer S } ? S : never) : never) {
  const { data } = await supabase.from('live_broadcast')
    .select('youtube_egress_id, youtube_mirror_started_at').eq('id', 1).maybeSingle();
  return data as { youtube_egress_id: string | null; youtube_mirror_started_at: string | null } | null;
}

export async function GET() {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'HQ only.' }, 403);
  const st = await mirrorState(ctx.supabase);
  return json({ ok: true, mirrorOn: !!st?.youtube_egress_id, startedAt: st?.youtube_mirror_started_at ?? null,
    keyConfigured: !!process.env.YOUTUBE_STREAM_KEY });
}

export async function POST(req: Request) {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'Only the HQ broadcast team can control the YouTube mirror.' }, 403);
  const body = await req.json().catch(() => ({})) as { action?: string };
  const lk = livekitEnv();
  if (!lk) return json({ ok: false, error: 'LiveKit is not set up on the server yet.' }, 503);
  const egress = new EgressClient(lk.http, lk.key, lk.secret);
  const st = await mirrorState(ctx.supabase);

  if (body.action === 'start') {
    const bc = await getBroadcast();
    if (!bc.live) return json({ ok: false, error: 'Start the ADITH livestream first, then start the YouTube mirror.' }, 409);
    if (st?.youtube_egress_id) return json({ ok: true, mirrorOn: true, already: true });
    const key = process.env.YOUTUBE_STREAM_KEY;
    if (!key) return json({ ok: false, needsKey: true,
      error: 'YouTube stream key not set yet. In Vercel: Project adith-workspace → Settings → Environment Variables → add YOUTUBE_STREAM_KEY (value from YouTube Studio → Go Live → Stream key), then redeploy. Never paste the key in chat.' }, 503);
    const rtmp = (process.env.YOUTUBE_RTMP_URL || 'rtmp://a.rtmp.youtube.com/live2').replace(/\/$/, '');
    const origin = new URL(req.url).origin;
    try {
      const info = await egress.startRoomCompositeEgress(LIVE_ROOM,
        new StreamOutput({ protocol: StreamProtocol.RTMP, urls: [`${rtmp}/${key}`] }),
        { layout: 'adith-programme', customBaseUrl: `${origin}/live/egress`,
          encodingOptions: EncodingOptionsPreset.H264_1080P_30 });
      await ctx.supabase.from('live_broadcast').update({
        youtube_egress_id: info.egressId, youtube_mirror_started_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', 1);
      return json({ ok: true, mirrorOn: true });
    } catch {
      return json({ ok: false, error: 'YouTube mirror could not start. Check the stream key in Vercel and the LiveKit egress quota (free tier is about 60 minutes/month).' }, 502);
    }
  }
  if (body.action === 'stop') {
    if (st?.youtube_egress_id) { try { await egress.stopEgress(st.youtube_egress_id); } catch { /* already ended */ } }
    await ctx.supabase.from('live_broadcast').update({
      youtube_egress_id: null, youtube_mirror_started_at: null, updated_at: new Date().toISOString(),
    }).eq('id', 1);
    return json({ ok: true, mirrorOn: false });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
