import { notFound } from 'next/navigation';
import { staffProfile } from '@/lib/staffProfile';
import StaffProfileView from '@/components/ws/StaffProfileView';

export default async function HqStaffProfile({ params }: { params: Promise<{ id: string }> }) {
  const p = await staffProfile((await params).id);
  if (!p) notFound();
  return <StaffProfileView p={p} back="/hq/people" />;
}
