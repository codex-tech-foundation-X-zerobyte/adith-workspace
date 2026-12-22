import 'server-only';
import { publicClient } from '@/lib/supabase/server';

export const LIVE_ROOM = 'adith-live';
export type LiveScene = 'camera' | 'camera2' | 'screen' | 'camera-screen';
export type Broadcast = { live: boolean; title: string; scene: LiveScene; startedAt: string | null };

export function livekitEnv() {
  const url = process.env.LIVEKIT_URL, key = process.env.LIVEKIT_API_KEY, secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret, http: url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:') };
}

// The platform broadcast state: one row the HQ Live studio flips. This is
// the main live path — viewers watch on ADITH, no YouTube needed.
export async function getBroadcast(): Promise<Broadcast> {
  try {
    const { data } = await publicClient().from('live_broadcast')
      .select('status, title, scene, started_at').eq('id', 1).maybeSingle();
    if (!data) return { live: false, title: 'ADITH live', scene: 'camera', startedAt: null };
    return {
      live: data.status === 'live',
      title: data.title as string,
      scene: data.scene as LiveScene,
      startedAt: (data.started_at as string | null) ?? null,
    };
  } catch {
    return { live: false, title: 'ADITH live', scene: 'camera', startedAt: null };
  }
}
