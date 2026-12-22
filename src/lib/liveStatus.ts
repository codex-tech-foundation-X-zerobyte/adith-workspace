import { cache } from 'react';
import { publicClient } from '@/lib/supabase/server';
import { youtubeLive, youtubeVideoLive, type YtLive } from '@/lib/youtubeLive';

export type LiveStatus = YtLive & {
  source: 'public' | 'unlisted' | null;
  // Watch-link video HQ pasted for an Unlisted test (null when none saved),
  // whether or not it is live right now.
  linkedVideoId: string | null;
};

// One live state for hero, header, landing Live section, /live and HQ studio:
// a Public stream auto-detected on @ADITHtech, or the exact Unlisted video
// whose watch link HQ pasted in the Live studio. Private never shows.
export const getLiveStatus = cache(async (): Promise<LiveStatus> => {
  let linkedVideoId: string | null = null;
  try {
    const { data } = await publicClient().from('live_youtube_link').select('video_id').eq('id', 1).maybeSingle();
    linkedVideoId = (data?.video_id as string | undefined) ?? null;
  } catch { linkedVideoId = null; }
  const [pub, linked] = await Promise.all([
    youtubeLive(),
    linkedVideoId ? youtubeVideoLive(linkedVideoId) : Promise.resolve<YtLive>({ live: false, videoId: null, title: null }),
  ]);
  if (pub.live) return { ...pub, source: 'public', linkedVideoId };
  if (linked.live) return { ...linked, source: 'unlisted', linkedVideoId };
  return { live: false, videoId: null, title: null, source: null, linkedVideoId };
});
