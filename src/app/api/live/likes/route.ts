import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { publicClient } from '@/lib/supabase/server';
import { getBroadcast } from '@/lib/platformLive';

// Viewer likes: one per device/session per broadcast (unique constraint),
// count resets when a new broadcast starts. Only a hash is stored.
export const dynamic = 'force-dynamic';
const json = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { 'cache-control': 'no-store' } });

async function countLikes(startedAt: string | null): Promise<number> {
  if (!startedAt) return 0;
  const { count } = await publicClient().from('live_likes')
    .select('id', { count: 'exact', head: true })
    .eq('broadcast_started_at', startedAt);
  return count ?? 0;
}

export async function GET() {
  const bc = await getBroadcast();
  return json({ ok: true, live: bc.live, likes: bc.live ? await countLikes(bc.startedAt) : 0, startedAt: bc.startedAt });
}

export async function POST(req: Request) {
  const bc = await getBroadcast();
  if (!bc.live || !bc.startedAt) return json({ ok: false, error: 'ADITH is not live right now.' }, 409);
  const b = await req.json().catch(() => ({})) as { sessionId?: string };
  // Hash the device session only: IPs rotate behind proxies/VPNs, which
  // would let one device like/comment repeatedly. IP is fallback only.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const sessionHash = createHash('sha256')
    .update((b.sessionId ?? '').trim().slice(0, 80) || `ip:${ip}`)
    .digest('hex');
  const { error } = await publicClient().from('live_likes')
    .insert({ broadcast_started_at: bc.startedAt, session_hash: sessionHash });
  // Unique violation = this device already liked this broadcast. Fine.
  if (error && error.code !== '23505') return json({ ok: false, error: 'Like could not be saved.' }, 500);
  return json({ ok: true, likes: await countLikes(bc.startedAt) });
}
