import { notFound } from 'next/navigation';
import InviteLinkBanner from '@/components/InviteLinkBanner';
import { getAccess } from '@/lib/access';
import InviteForm from '@/components/InviteForm';
import PeopleView from '@/components/ws/PeopleView';
import { PageHead } from '@/components/ws/Bits';
import { peopleRows, openRoles } from '@/lib/peopleData';
import { createClient } from '@/lib/supabase/server';
import { grantWrite, revokeWrite } from './actions';

export default async function CompanyPeople({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ invited?: string; error?: string; msg?: string; granted?: string; revoked?: string }> }) {
  const [{ slug }, sp, a] = await Promise.all([params, searchParams, getAccess()]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: ok } = await supabase.rpc('is_company_admin', { cid: company.id }); // admins and HQ may see the full list; HQ viewing another company is read-only
  if (!ok) return <><PageHead title="People" sub={`Who can access ${company.name}.`} /><div className="gl cd mut">Only company admins can see the full access list.</div></>;
  const [rows, roles] = await Promise.all([peopleRows(company.id), openRoles(company.id)]);
  const readOnly = a?.readOnlyIds.has(company.id) ?? false;
  const isOwnerAdmin = a?.adminIds.has(company.id) ?? false;

  // Co-founders who can view this company: HQ members who are not staff here.
  // Only this company's own admin sees the grant controls.
  let founders: { userId: string; name: string; workerId: string; granted: boolean }[] = [];
  if (isOwnerAdmin) {
    const [{ data: hq }, { data: staffHere }, { data: grants }] = await Promise.all([
      supabase.from('memberships').select('user_id, role').is('company_id', null),
      supabase.from('memberships').select('user_id').eq('company_id', company.id),
      supabase.from('company_write_grants').select('user_id').eq('company_id', company.id).is('revoked_at', null),
    ]);
    const staffIds = new Set((staffHere ?? []).map((m) => m.user_id));
    const grantedIds = new Set((grants ?? []).map((g) => g.user_id));
    const ids = (hq ?? []).map((m) => m.user_id).filter((id) => !staffIds.has(id));
    if (ids.length) {
      const [{ data: profs }, { data: wids }] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email').in('id', ids),
        supabase.from('worker_ids').select('user_id, worker_id').in('user_id', ids),
      ]);
      const nameOf = new Map((profs ?? []).map((p) => [p.id, p.full_name || p.email || 'Co-founder']));
      const widOf = new Map((wids ?? []).map((w) => [w.user_id, w.worker_id]));
      founders = ids.map((id) => ({ userId: id, name: nameOf.get(id) ?? 'Co-founder', workerId: widOf.get(id) ?? '', granted: grantedIds.has(id) }));
    }
  }

  return (
    <>
      <PeopleView title="People" sub={`Teams and workload across ${company.name}.`} rows={rows} openRoles={roles}>
        {readOnly ? (
          <p className="mut" style={{ fontSize: 14, margin: 0 }}>Read-only: inviting people here is for the {company.name} owner, or a co-founder they have granted write access.</p>
        ) : (
          <details className="npd" open={!!sp.error || !!sp.invited}>
            <summary className="pb pri">+ Invite someone</summary>
            <div className="npf"><InviteForm companies={a?.companies ?? []} back={`/c/${slug}/people`} fixedCompany={company.id} /></div>
            {sp.invited && <p role="status" style={{ color: 'var(--ac)' }}>{sp.invited === 'existing' ? 'This person already has an account, so they now have access. They can just sign in with their worker ID or email.' : 'Invite ready. Copy their worker ID and the set-password link below and send both to them. The link expires in 24 hours.'}</p>}
            {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.msg || 'The invite could not be sent.'}</p>}
            <InviteLinkBanner />
          </details>
        )}
      </PeopleView>
      {isOwnerAdmin && (
        <section className="gl cd" style={{ marginTop: 16, display: 'grid', gap: 12 }} aria-label="Co-founder write access">
          <div>
            <h2 style={{ fontSize: 18, margin: 0 }}>Co-founder write access</h2>
            <p className="mut" style={{ fontSize: 14, margin: '6px 0 0' }}>Other co-founders can view {company.name} but cannot change anything here. Grant read and write only when you want them to work in this company; you can revoke it any time. Inviting them as staff also gives write access.</p>
          </div>
          {sp.granted && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Write access granted.</p>}
          {sp.revoked && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Write access revoked. They are read-only here again.</p>}
          {founders.length === 0 && <p className="mut" style={{ margin: 0, fontSize: 14 }}>No other co-founders yet.</p>}
          {founders.map((f) => (
            <div key={f.userId} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid var(--bd)', paddingTop: 12 }}>
              <span style={{ flex: '1 1 220px', minWidth: 0 }}>
                <b style={{ fontWeight: 500 }}>{f.name}</b>
                <span className="mut" style={{ display: 'block', fontSize: 13 }}>{f.workerId ? `${f.workerId} · ` : ''}{f.granted ? 'Read and write (granted by you)' : 'Read-only'}</span>
              </span>
              {f.granted ? (
                <form action={revokeWrite.bind(null, slug, company.id, f.userId)}><button className="pb" type="submit">Revoke write access</button></form>
              ) : (
                <form action={grantWrite.bind(null, slug, company.id, f.userId)}><button className="pb pri" type="submit">Grant read and write</button></form>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
