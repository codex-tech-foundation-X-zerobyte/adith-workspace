import { redirect } from 'next/navigation';

// Meetings now live on one page (list and detail together), so the old address forwards there.
export default async function MeetingRedirect({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  redirect(`/c/${slug}/meetings?m=${encodeURIComponent(id)}`);
}
