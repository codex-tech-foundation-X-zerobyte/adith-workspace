'use client';
import Link from 'next/link';
import { useLiveStatus, type ClientLive } from '@/components/useLiveStatus';
import PlatformLivePlayer from '@/components/PlatformLivePlayer';
import LikeButton from '@/components/LikeButton';

const embed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&rel=0`;

export default function LiveSectionClient({ initial, channelUrl }: { initial: ClientLive; channelUrl: string }) {
  const yt = useLiveStatus(initial);
  return (
    <section className="w sec" id="live" style={{ paddingTop: 0 }}>
      <div className="mono mut">Live</div>
      <h2 style={{ fontSize: 'clamp(30px,4vw,48px)', marginTop: 14 }}>
        {yt.live ? <>We are <span style={{ color: 'var(--ac)' }}>live now</span>.</> : <>Launches and presentations, <span style={{ color: 'var(--ac)' }}>as they happen</span>.</>}
      </h2>
      <div style={yt.live && yt.source === 'platform'
        ? { marginTop: 28, background: 'transparent' }
        : { marginTop: 28, border: '1px solid var(--bd)', borderRadius: 20, background: 'var(--card)', overflow: 'hidden' }}>
        {yt.live && yt.source === 'platform' ? (
          <>
            <PlatformLivePlayer initial={yt} />
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '18px 22px' }}>
              <strong style={{ fontSize: 18, fontWeight: 500, flex: '1 1 240px' }}>{yt.title ?? 'ADITH live'}</strong>
              <LikeButton likes={yt.likes ?? 0} startedAt={yt.startedAt} />
              <Link className="btn pri" href="/live">Watch and ask questions</Link>
            </div>
          </>
        ) : yt.live && yt.videoId ? (
          <>
            <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000' }}>
              <iframe src={embed(yt.videoId)} title={yt.title ?? 'ADITH live on YouTube'}
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
              <span className="onair" style={{ position: 'absolute', top: 16, left: 16, pointerEvents: 'none' }}><i />LIVE</span>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '18px 22px' }}>
              <strong style={{ fontSize: 18, fontWeight: 500, flex: '1 1 240px' }}>{yt.title ?? 'ADITH live'}</strong>
              <Link className="btn pri" href="/live">Watch and ask questions</Link>
            </div>
          </>
        ) : (
          <div style={{ padding: 'clamp(24px,4vw,44px)', display: 'grid', gap: 14 }}>
            <span className="chip mut" style={{ justifySelf: 'start' }}>Not live right now</span>
            <strong style={{ fontSize: 'clamp(22px,3vw,32px)', fontWeight: 500, lineHeight: 1.2 }}>ADITH opens Sunday 10 January 2027, live online.</strong>
            <p className="mut" style={{ fontSize: 16, lineHeight: 1.6, margin: 0, maxWidth: 640 }}>
              The opening livestream will appear here automatically when we start it in our Live studio. Watch right here on ADITH.
              Join from anywhere, no physical venue.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
              <Link className="btn pri" href="/live">Live page</Link>
              <a className="btn" href={channelUrl} target="_blank" rel="noreferrer">YouTube @ADITHtech</a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
