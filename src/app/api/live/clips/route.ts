import { NextResponse } from 'next/server';
import { asHq } from '@/lib/liveHq';
import { getBroadcast } from '@/lib/platformLive';
import { publicClient } from '@/lib/supabase/server';

// Clip markers: storage-light (timestamp/title/scene only, no video on
// ADITH). Retention cap keeps the newest 200. When the YouTube mirror is
// on, markers export as timestamp links into the YouTube VOD.
export const dynamic = 'force-dynamic';
const CAP = 200;
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { 'cache-control': 'no-store' } });

export async function GET() {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'HQ only.' }, 403);
  const [{ data: markers }, { data: link }] = await Promise.all([
    ctx.supabase.from('live_clip_markers').select('*').order('created_at', { ascending: false }).limit(CAP),
    publicClient().from('live_youtube_link').select('video_id').eq('id', 1).maybeSingle(),
  ]);
  const rows = markers ?? [];
  return json({ ok: true, markers: rows, cap: CAP, youtubeVideoId: (link?.video_id as string | undefined) ?? null,
    storageNote: 'Markers only — about 0 MB of video stored on ADITH. Full 1080p recording would be about 1.8 GB/hour.' });
}

export async function POST(req: Request) {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'Only the HQ broadcast manager can mark clips.' }, 403);
  const b = await req.json().catch(() => ({})) as { title?: string };
  const bc = await getBroadcast();
  const offset = bc.live && bc.startedAt ? Math.max(0, Math.floor((Date.now() - Date.parse(bc.startedAt)) / 1000)) : 0;
  const { data: link } = await publicClient().from('live_youtube_link').select('video_id').eq('id', 1).maybeSingle();
  const { error } = await ctx.supabase.from('live_clip_markers').insert({
    broadcast_started_at: bc.startedAt, title: (b.title ?? '').trim().slice(0, 160) || `Clip at ${Math.floor(offset / 60)}:${String(offset % 60).padStart(2, '0')}`,
    scene: bc.scene, kind: 'manual', offset_seconds: offset,
    youtube_video_id: (link?.video_id as string | undefined) ?? null, created_by: ctx.user.id,
  });
  if (error) return json({ ok: false, error: 'Could not mark the clip.' }, 500);
  // Retention cap: delete beyond newest CAP.
  const { data: old } = await ctx.supabase.from('live_clip_markers')
    .select('id').order('created_at', { ascending: false }).range(CAP, CAP + 100);
  if (old?.length) await ctx.supabase.from('live_clip_markers').delete().in('id', old.map((r) => r.id));
  return json({ ok: true, offsetSeconds: offset });
}

export async function DELETE(req: Request) {
  const ctx = await asHq();
  if (!ctx) return json({ ok: false, error: 'HQ only.' }, 403);
  const b = await req.json().catch(() => ({})) as { id?: string };
  if (!b.id) return json({ ok: false, error: 'Missing marker.' }, 400);
  const { error } = await ctx.supabase.from('live_clip_markers').delete().eq('id', b.id);
  return error ? json({ ok: false, error: 'Could not delete.' }, 500) : json({ ok: true });
}
