import Link from 'next/link';
import { notFound } from 'next/navigation';
import LiveRoom from '@/components/ws/LiveRoom';
import { loadRoom } from '@/lib/presentationData';

// The client in the presentation room: view-only stage, presence, questions.
// Row security only lets an invited client of this company load the session.
export default async function PortalRoom({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await loadRoom(id);
  if (!r) notFound();
  return (
    <>
      <p style={{ margin: '0 0 16px' }}><Link href={`/portal/${slug}/presentations`} style={{ color: 'var(--ink)' }}>Back to presentations</Link></p>
      <h1 style={{ fontSize: 30, margin: '0 0 6px' }}>{r.title}</h1>
      <p className="mut" style={{ marginTop: 0 }}>{r.isPresenter ? 'You are presenting.' : `${r.presenterName} is presenting. You are watching live.`}</p>
      <LiveRoom key={r.id} id={r.id} title={r.title} presenterName={r.presenterName} isPresenter={r.isPresenter} me={r.me} initial={r.state} ended={r.ended} bars={r.bars} notes={r.notes} />
    </>
  );
}
