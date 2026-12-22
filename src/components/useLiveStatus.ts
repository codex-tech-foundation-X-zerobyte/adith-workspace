'use client';
import { useEffect, useState } from 'react';

export type ClientLive = {
  live: boolean; videoId: string | null; title: string | null;
  source?: 'platform' | 'public' | 'unlisted' | null;
  scene?: 'camera' | 'camera2' | 'screen' | 'camera-screen';
  likes?: number; startedAt?: string | null; youtubeMirror?: boolean;
};

// Realtime without refresh: poll the tiny live-status endpoint every 5s,
// pause while the tab is hidden, check immediately when it becomes visible.
export function useLiveStatus(initial: ClientLive): ClientLive {
  const [s, setS] = useState<ClientLive>(initial);
  useEffect(() => {
    let stop = false;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('/api/live-status', { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => { if (!stop) setS({ live: !!d.live, videoId: d.videoId ?? null, title: d.title ?? null, source: d.source ?? null, scene: d.scene ?? 'camera', likes: d.likes ?? 0, startedAt: d.startedAt ?? null, youtubeMirror: !!d.youtubeMirror }); })
        .catch(() => {});
    };
    check();
    const t = setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  return s;
}
