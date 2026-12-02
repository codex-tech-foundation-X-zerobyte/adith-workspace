import PresentationBoard from '@/components/ws/PresentationBoard';
import { sessionsList } from '@/lib/presentationData';

export default async function CompanyPresentations({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PresentationBoard base={`/c/${slug}/presentations`} sessions={await sessionsList()} empty="Nothing is live right now. When someone starts a session for you, it shows up here." />;
}
