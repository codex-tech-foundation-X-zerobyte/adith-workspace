import { NextResponse } from 'next/server';
import { getLiveStatus } from '@/lib/liveStatus';

// Hero/header/landing realtime polling (5s, paused when tab hidden).
export const dynamic = 'force-dynamic';

export async function GET() {
  const s = await getLiveStatus();
  return NextResponse.json(
    { live: s.live, videoId: s.live ? s.videoId : null, title: s.live ? s.title : null, source: s.source, scene: s.scene, likes: s.likes, startedAt: s.startedAt, youtubeMirror: s.youtubeMirror },
    { headers: { 'cache-control': 'no-store' } },
  );
}
