import { getAccess } from '@/lib/access';
import InviteLinkBanner from '@/components/InviteLinkBanner';
import InviteForm from '@/components/InviteForm';
import PeopleView from '@/components/ws/PeopleView';
import { peopleRows, openRoles } from '@/lib/peopleData';

export default async function People({ searchParams }: { searchParams: Promise<{ invited?: string; error?: string; msg?: string }> }) {
  const [a, sp, rows, roles] = await Promise.all([getAccess(), searchParams, peopleRows(), openRoles()]);
  return (
    <PeopleView title="People" sub="Teams and workload across the group." rows={rows} openRoles={roles}>
      <details className="npd" open={!!sp.error || !!sp.invited}>
        <summary className="pb pri">+ Invite someone</summary>
        <div className="npf"><InviteForm companies={a?.companies ?? []} back="/hq/people" /></div>
        {sp.invited && <p role="status" style={{ color: 'var(--ac)' }}>{sp.invited === 'existing' ? 'This person already has an account, so they now have access. They can just sign in.' : 'Invite ready. Copy the set-password link below and send it to them.'}</p>}
        {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.msg || 'The invite could not be sent.'}</p>}
      <InviteLinkBanner /></details>
    </PeopleView>
  );
}
