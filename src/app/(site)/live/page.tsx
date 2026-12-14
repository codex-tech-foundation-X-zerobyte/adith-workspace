import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import AutoRefresh from '@/components/AutoRefresh';
import LiveBoard, { type Stream, type Question } from '@/components/LiveBoard';

export const metadata: Metadata = { title: 'Live' };
export const dynamic = 'force-dynamic';

// Live board: what is on now, what is coming and replays, with viewer questions the team has approved.
export default async function Live() {
  const supabase = await createClient();
  const [{ data }, { data: qs }] = await Promise.all([
    supabase.from('live_streams').select('id, title, description, status, scheduled_at, playback_url, scene').order('scheduled_at', { ascending: false, nullsFirst: false }).limit(30),
    supabase.from('live_questions').select('id, stream_id, name, body').eq('approved', true).order('created_at').limit(300),
  ]);
  const all = (data ?? []) as Stream[];
  const rank = (s: Stream) => (s.status === 'live' ? 0 : s.status === 'scheduled' ? 1 : 2);
  const time = (s: Stream) => (s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0);
  const streams = all.filter((s) => s.status !== 'ended' || s.playback_url).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? time(a) - time(b) : time(b) - time(a)));
  return (
    <div className="w" style={{ paddingTop: 56, paddingBottom: 96 }}>
      <AutoRefresh seconds={15} />
      <div className="mono hd" style={{ color: 'var(--ac)' }}>Live</div>
      <h1 className="hd" style={{ fontSize: 'clamp(36px,5vw,60px)', lineHeight: 1.05, margin: '16px 0 36px', animationDelay: '.1s' }}>Launches and presentations, <span style={{ color: 'var(--ac)' }}>as they happen</span></h1>
      <LiveBoard streams={streams} questions={(qs ?? []) as Question[]} />
    </div>
  );
}
