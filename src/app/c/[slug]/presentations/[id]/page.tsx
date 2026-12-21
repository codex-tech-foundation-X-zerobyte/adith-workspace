import { notFound } from 'next/navigation';
import LiveRoom from '@/components/ws/LiveRoom';
import { loadRoom } from '@/lib/presentationData';

export default async function CompanyRoom({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await loadRoom(id);
  if (!r) notFound();
  return <LiveRoom key={r.id} id={r.id} title={r.title} presenterName={r.presenterName} isPresenter={r.isPresenter} me={r.me} initial={r.state} ended={r.ended} bars={r.bars} notes={r.notes} companyClients={r.companyClients} backPath={`/c/${slug}/presentations/${r.id}`} />;
}
