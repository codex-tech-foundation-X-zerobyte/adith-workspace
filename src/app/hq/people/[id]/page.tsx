import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import { staffProfile } from '@/lib/staffProfile';
import StaffProfileView from '@/components/ws/StaffProfileView';
import MemberAdminPanel from '@/components/ws/MemberAdminPanel';

export default async function HqStaffProfile({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ reset?: string; saved?: string; removed?: string; error?: string; msg?: string }>;
}) {
  const [{ id }, sp, a] = await Promise.all([params, searchParams, getAccess()]);
  const p = await staffProfile(id);
  if (!p) notFound();
  const supabase = await createClient();
  const { data: m } = await supabase.from('memberships').select('company_id').eq('id', id).maybeSingle();
  const isSelf = a?.user.id === p.userId;
  // Role management stays with the company's own admin (Batch B); the
  // group owner still gets the password reset link from here.
  const canManage = !isSelf && !!m?.company_id && (a?.adminIds.has(m.company_id) ?? false);
  const { data: canReset } = isSelf ? { data: false } : await supabase.rpc('can_reset_password_for', { target: p.userId });
  return (
    <StaffProfileView p={p} back="/hq/people">
      <MemberAdminPanel back={`/hq/people/${id}`} name={p.name} userId={p.userId} membershipId={p.id}
        role={p.role} companyName={p.company} canReset={!!canReset} canManage={canManage} sp={sp} />
    </StaffProfileView>
  );
}
