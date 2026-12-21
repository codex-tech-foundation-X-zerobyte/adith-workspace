import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import { staffProfile } from '@/lib/staffProfile';
import StaffProfileView from '@/components/ws/StaffProfileView';
import MemberAdminPanel from '@/components/ws/MemberAdminPanel';

export default async function CompanyStaffProfile({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ reset?: string; saved?: string; removed?: string; error?: string; msg?: string }>;
}) {
  const [{ slug, id }, sp, a] = await Promise.all([params, searchParams, getAccess()]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: ok } = await supabase.rpc('is_company_admin', { cid: company.id }); // same rule as the People list
  const p = ok ? await staffProfile(id, company.id) : null;
  if (!p) notFound();
  // Manage-access panel: only this company's real admin manages roles here;
  // password reset follows can_reset_password_for (group owner or real
  // admin). A read-only co-founder sees neither.
  const isSelf = a?.user.id === p.userId;
  const canManage = !isSelf && (a?.adminIds.has(company.id) ?? false);
  const { data: canReset } = isSelf ? { data: false } : await supabase.rpc('can_reset_password_for', { target: p.userId });
  return (
    <StaffProfileView p={p} back={`/c/${slug}/people`}>
      <MemberAdminPanel back={`/c/${slug}/people/${id}`} name={p.name} userId={p.userId} membershipId={p.id}
        role={p.role} companyName={company.name} canReset={!!canReset} canManage={canManage} sp={sp} />
    </StaffProfileView>
  );
}
