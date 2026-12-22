import { cache } from 'react';
import { publicClient } from '@/lib/supabase/server';
import { youtubeLive, youtubeVideoLive, type YtLive } from '@/lib/youtubeLive';
import { getBroadcast, type LiveScene } from '@/lib/platformLive';

export type LiveStatus = YtLive & {
  // 'platform' = ADITH's own broadcast from the HQ Live studio (the main
  // path: viewers watch on ADITH). YouTube sources are an optional mirror.
  source: 'platform' | 'public' | 'unlisted' | null;
  scene: LiveScene;
  linkedVideoId: string | null;
};

export const getLiveStatus = cache(async (): Promise<LiveStatus> => {
  const bc = await getBroadcast();
  if (bc.live) return { live: true, videoId: null, title: bc.title, source: 'platform', scene: bc.scene, linkedVideoId: null };
  let linkedVideoId: string | null = null;
  try {
    const { data } = await publicClient().from('live_youtube_link').select('video_id').eq('id', 1).maybeSingle();
    linkedVideoId = (data?.video_id as string | undefined) ?? null;
  } catch { linkedVideoId = null; }
  const [pub, linked] = await Promise.all([
    youtubeLive(),
    linkedVideoId ? youtubeVideoLive(linkedVideoId) : Promise.resolve<YtLive>({ live: false, videoId: null, title: null }),
  ]);
  if (pub.live) return { ...pub, source: 'public', scene: 'camera', linkedVideoId };
  if (linked.live) return { ...linked, source: 'unlisted', scene: 'camera', linkedVideoId };
  return { live: false, videoId: null, title: null, source: null, scene: 'camera', linkedVideoId };
});
