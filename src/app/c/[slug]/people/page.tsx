import { notFound } from 'next/navigation';
import InviteLinkBanner from '@/components/InviteLinkBanner';
import { getAccess } from '@/lib/access';
import InviteForm from '@/components/InviteForm';
import PeopleView from '@/components/ws/PeopleView';
import { PageHead } from '@/components/ws/Bits';
import { peopleRows, openRoles } from '@/lib/peopleData';
import { createClient } from '@/lib/supabase/server';

export default async function CompanyPeople({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ invited?: string; error?: string; msg?: string }> }) {
  const [{ slug }, sp, a] = await Promise.all([params, searchParams, getAccess()]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: ok } = await supabase.rpc('is_company_admin', { cid: company.id }); // admins and HQ may invite and see the full list
  if (!ok) return <><PageHead title="People" sub={`Who can access ${company.name}.`} /><div className="gl cd mut">Only company admins can see the full access list.</div></>;
  const [rows, roles] = await Promise.all([peopleRows(company.id), openRoles(company.id)]);
  return (
    <PeopleView title="People" sub={`Teams and workload across ${company.name}.`} rows={rows} openRoles={roles}>
      <details className="npd" open={!!sp.error || !!sp.invited}>
        <summary className="pb pri">+ Invite someone</summary>
        <div className="npf"><InviteForm companies={a?.companies ?? []} back={`/c/${slug}/people`} fixedCompany={company.id} /></div>
        {sp.invited && <p role="status" style={{ color: 'var(--ac)' }}>{sp.invited === 'existing' ? 'This person already has an account, so they now have access. They can just sign in.' : 'Invite ready. Copy the set-password link below and send it to them.'}</p>}
        {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.msg || 'The invite could not be sent.'}</p>}
      <InviteLinkBanner /></details>
    </PeopleView>
  );
}
