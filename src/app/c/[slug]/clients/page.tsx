import { notFound } from 'next/navigation';
import InviteLinkBanner from '@/components/InviteLinkBanner';
import { createClient } from '@/lib/supabase/server';
import ClientsView from '@/components/ws/ClientsView';
import { PageHead } from '@/components/ws/Bits';
import { clientRows, clientPreview } from '@/lib/clientsData';
import { invite } from '@/lib/invite';

export default async function CompanyClients({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string; invited?: string; error?: string; msg?: string; revoked?: string; saved?: string; reset?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: ok } = await supabase.rpc('is_company_admin', { cid: company.id });
  if (!ok) return <><PageHead title="Client portal" sub="External clients with their own access boundary." /><div className="gl cd mut">Only company admins can manage clients.</div></>;
  const rows = await clientRows(company.id), base = `/c/${slug}/clients`;
  const sel = rows.find((r) => r.id === sp.c) ?? rows[0];
  const preview = sel ? await clientPreview(sel) : null;
  const flash = sp.error ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.msg || 'That did not work. Check your access.'}</p>
    : sp.invited ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.invited === 'existing' ? 'This person already has an account, so they now have client access.' : 'Invite ready. Copy the set-password link below and send it to them.'}</p>
    : sp.revoked ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Access revoked.</p>
    : sp.saved ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Saved.</p>
    : sp.reset ? <><p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Reset link ready. Copy it below and send it to them.</p><InviteLinkBanner /></> : null;
  return (
    <ClientsView base={base} rows={rows} sel={sel} preview={preview} flash={flash}
      invite={<details className="npd" open={!!sp.error || !!sp.invited} style={{ margin: 0 }}><summary className="pb pri" style={{ height: 34, fontSize: 13 }}>Invite</summary>
        <form action={invite} className="npf" style={{ display: 'grid', gap: 10 }}>
          <input type="hidden" name="back" value={base} /><input type="hidden" name="role" value="client" /><input type="hidden" name="company_id" value={company.id} />
          <label className="mono mut" htmlFor="cn">Client name</label><input id="cn" name="full_name" type="text" maxLength={120} placeholder="Contact name" />
          <label className="mono mut" htmlFor="ce">Client email</label><input id="ce" name="email" type="email" required maxLength={200} />
          <button className="pb pri" type="submit">Create invite link</button></form><InviteLinkBanner /></details>} />
  );
}
