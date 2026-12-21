import { notFound } from 'next/navigation';
import LiveRoom from '@/components/ws/LiveRoom';
import { loadRoom } from '@/lib/presentationData';

export default async function HqRoom({ params }: { params: Promise<{ id: string }> }) {
  const r = await loadRoom((await params).id);
  if (!r) notFound();
  return <LiveRoom key={r.id} id={r.id} title={r.title} presenterName={r.presenterName} isPresenter={r.isPresenter} me={r.me} initial={r.state} ended={r.ended} bars={r.bars} notes={r.notes} goLiveHref="/hq/live" companyClients={r.companyClients} backPath={`/hq/presentations/${r.id}`} />;
}
