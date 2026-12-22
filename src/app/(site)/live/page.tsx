import type { Metadata } from 'next';
import { publicClient as createClient } from '@/lib/supabase/server';
import AutoRefresh from '@/components/AutoRefresh';
import LiveBoard, { type Stream, type Question } from '@/components/LiveBoard';
import { ytEmbedUrl } from '@/lib/youtubeLive';
import { getLiveStatus } from '@/lib/liveStatus';

export const metadata: Metadata = { title: 'Live' };
export const revalidate = 60;

// Live board: what is on now, what is coming and replays, with viewer questions the team has approved.
export default async function Live() {
  const supabase = createClient();
  const [{ data }, { data: qs }] = await Promise.all([
    supabase.from('live_streams').select('id, title, description, status, scheduled_at, playback_url, scene').order('scheduled_at', { ascending: false, nullsFirst: false }).limit(30),
    supabase.from('live_questions').select('id, stream_id, name, body').eq('approved', true).order('created_at').limit(300),
  ]);
  // A manual stream flag is only a local rehearsal — never present it as
  // LIVE to visitors. Only the real YouTube broadcast below is live.
  const all = ((data ?? []) as Stream[]).map((s) => (s.status === 'live' ? { ...s, status: 'scheduled' as const } : s));
  const rank = (s: Stream) => (s.status === 'live' ? 0 : s.status === 'scheduled' ? 1 : 2);
  const time = (s: Stream) => (s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0);
  const streams = all.filter((s) => s.status !== 'ended' || s.playback_url).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? time(a) - time(b) : time(b) - time(a)));
  // YouTube is the broadcast and leads this page when live: Public streams
  // auto-detect; Unlisted only via the watch link HQ pasted in Live studio;
  // Private never appears.
  const yt = await getLiveStatus();
  if (yt.live && yt.videoId) {
    streams.unshift({ id: `yt-${yt.videoId}`, title: yt.title ?? 'ADITH live on YouTube', description: 'Live now on YouTube @ADITHtech.', status: 'live', scheduled_at: null, playback_url: ytEmbedUrl(yt.videoId), scene: null });
  }
  return (
    <div className="w" style={{ paddingTop: 56, paddingBottom: 96 }}>
      <AutoRefresh seconds={15} />
      <div className="mono hd" style={{ color: 'var(--ac)' }}>Live</div>
      <h1 className="hd" style={{ fontSize: 'clamp(36px,5vw,60px)', lineHeight: 1.05, margin: '16px 0 36px', animationDelay: '.1s' }}>Launches and presentations, <span style={{ color: 'var(--ac)' }}>as they happen</span></h1>
      <LiveBoard streams={streams} questions={(qs ?? []) as Question[]} />
    </div>
  );
}
