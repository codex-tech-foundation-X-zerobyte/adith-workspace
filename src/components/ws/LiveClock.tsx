'use client';
import { useEffect, useState } from 'react';

// Time on air, counting up from the moment the stream went live.
export default function LiveClock({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (now === null) return <span className="mono" suppressHydrationWarning>00:00:00</span>;
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000)), p = (n: number) => String(n).padStart(2, '0');
  return <span className="mono" role="timer" aria-label="Time on air">{p(Math.floor(s / 3600))}:{p(Math.floor((s % 3600) / 60))}:{p(s % 60)}</span>;
}
