import { getAccess } from '@/lib/access';
import InviteLinkBanner from '@/components/InviteLinkBanner';
import ClientsView from '@/components/ws/ClientsView';
import { clientRows, clientPreview } from '@/lib/clientsData';
import { invite } from '@/lib/invite';

export default async function HqClients({ searchParams }: { searchParams: Promise<{ c?: string; invited?: string; error?: string; msg?: string; revoked?: string; saved?: string; reset?: string }> }) {
  const [sp, a, rows] = await Promise.all([searchParams, getAccess(), clientRows()]);
  const sel = rows.find((r) => r.id === sp.c) ?? rows[0];
  const preview = sel ? await clientPreview(sel) : null;
  const flash = sp.error ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.msg || 'That did not work. Check your access.'}</p>
    : sp.invited ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.invited === 'existing' ? 'This person already has an account, so they now have client access.' : 'Invite ready. Copy the set-password link below and send it to them.'}</p>
    : sp.revoked ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Access revoked.</p>
    : sp.saved ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Saved.</p>
    : sp.reset ? <><p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Reset link ready. Copy it below and send it to them.</p><InviteLinkBanner /></> : null;
  return (
    <ClientsView base="/hq/clients" rows={rows} sel={sel} preview={preview} flash={flash}
      invite={<details className="npd" open={!!sp.error || !!sp.invited} style={{ margin: 0 }}><summary className="pb pri" style={{ height: 34, fontSize: 13 }}>Invite</summary>
        <form action={invite} className="npf" style={{ display: 'grid', gap: 10 }}>
          <input type="hidden" name="back" value="/hq/clients" /><input type="hidden" name="role" value="client" />
          <label className="mono mut" htmlFor="cn">Client name</label><input id="cn" name="full_name" type="text" maxLength={120} placeholder="Contact name" />
          <label className="mono mut" htmlFor="ce">Client email</label><input id="ce" name="email" type="email" required maxLength={200} />
          <label className="mono mut" htmlFor="cc">Company</label><select id="cc" name="company_id" required>{(a?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <button className="pb pri" type="submit">Create invite link</button></form><InviteLinkBanner /></details>} />
  );
}
