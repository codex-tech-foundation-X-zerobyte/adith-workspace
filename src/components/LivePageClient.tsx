'use client';
import { useLiveStatus, type ClientLive } from '@/components/useLiveStatus';
import PlatformLivePlayer from '@/components/PlatformLivePlayer';
import LiveComments from '@/components/LiveComments';
import LikeButton from '@/components/LikeButton';

const embed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&rel=0`;

// Client-side live mounting for /live (same realtime poll as the landing):
// player, likes and comments appear/disappear within seconds of the host
// starting or ending, no refresh, never "Nothing scheduled" while live.
export default function LivePageClient({ initial }: { initial: ClientLive }) {
  const yt = useLiveStatus(initial);
  if (!yt.live) return null;
  return (
    <div style={{ marginBottom: 36 }}>
      <div style={yt.source === 'platform'
        ? { marginBottom: 24 }
        : { border: '1px solid var(--bd)', borderRadius: 20, background: 'var(--card)', overflow: 'hidden', marginBottom: 24 }}>
        {yt.source === 'platform' ? (
          <PlatformLivePlayer initial={yt} />
        ) : yt.videoId ? (
          <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000' }}>
            <iframe src={embed(yt.videoId)} title={yt.title ?? 'ADITH live on YouTube'}
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
            <span className="onair" style={{ position: 'absolute', top: 16, left: 16, pointerEvents: 'none' }}><i />LIVE</span>
          </div>
        ) : null}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '18px 22px' }}>
          <div style={{ flex: '1 1 240px' }}>
            <strong style={{ fontSize: 20, fontWeight: 500 }}>{yt.title ?? 'ADITH live'}</strong>
            <div className="mut" style={{ fontSize: 14, marginTop: 4 }}>
              {yt.source === 'platform'
                ? 'Live on ADITH. Comments show on screen straight away — ask your question below.'
                : 'Live now on YouTube @ADITHtech.'}
            </div>
          </div>
          {yt.source === 'platform' && <LikeButton likes={yt.likes ?? 0} startedAt={yt.startedAt} />}
        </div>
      </div>
      {yt.source === 'platform' && <LiveComments />}
    </div>
  );
}
