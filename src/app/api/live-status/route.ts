import { NextResponse } from 'next/server';
import { getLiveStatus } from '@/lib/liveStatus';

// Hero/header/landing realtime polling (15s, paused when tab hidden).
export const revalidate = 15;

export async function GET() {
  const s = await getLiveStatus();
  return NextResponse.json(
    { live: s.live, videoId: s.live ? s.videoId : null, title: s.live ? s.title : null, source: s.source },
    { headers: { 'cache-control': 'public, max-age=10, s-maxage=15' } },
  );
}
