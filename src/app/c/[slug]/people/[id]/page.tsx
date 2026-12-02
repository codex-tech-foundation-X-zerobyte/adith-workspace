import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffProfile } from '@/lib/staffProfile';
import StaffProfileView from '@/components/ws/StaffProfileView';

export default async function CompanyStaffProfile({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: ok } = await supabase.rpc('is_company_admin', { cid: company.id }); // same rule as the People list
  const p = ok ? await staffProfile(id, company.id) : null;
  if (!p) notFound();
  return <StaffProfileView p={p} back={`/c/${slug}/people`} />;
}
