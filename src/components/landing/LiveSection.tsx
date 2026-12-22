import LiveSectionClient from './LiveSectionClient';
import { YT_CHANNEL_URL } from '@/lib/youtubeLive';
import { getLiveStatus } from '@/lib/liveStatus';

// Landing Live section: server renders the current state, then the client
// keeps it realtime (15s polling, paused when tab hidden) so the embed and
// LIVE badge appear/disappear on already-open pages without refresh.
export default async function LiveSection() {
  const yt = await getLiveStatus();
  return <LiveSectionClient initial={{ live: yt.live, videoId: yt.videoId, title: yt.title, source: yt.source, scene: yt.scene }} channelUrl={YT_CHANNEL_URL} />;
}
