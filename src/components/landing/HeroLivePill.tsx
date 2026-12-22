'use client';
import Link from 'next/link';
import { useLiveStatus, type ClientLive } from '@/components/useLiveStatus';

// Hero banner: Careers normally; the moment a stream is live it becomes a
// pulsing Live now pill to /live, and back when the stream ends. No refresh.
export default function HeroLivePill({ initial }: { initial: ClientLive }) {
  const live = useLiveStatus(initial);
  if (!live.live) return <Link href="/careers" className="ann hd"><b>New</b>Careers now open across all three companies &rarr;</Link>;
  return (
    <Link href="/live" className="ann hd live-pill">
      <span className="live-dot" aria-hidden="true" /><b>Live now</b>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{live.title ?? 'ADITH is live on YouTube'}</span> &rarr;
    </Link>
  );
}
