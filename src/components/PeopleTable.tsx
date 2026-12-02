import { createClient } from '@/lib/supabase/server';

const label: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group admin', company_admin: 'Company admin', manager: 'Manager', member: 'Member', client: 'Client', vendor: 'Vendor' };

export default async function PeopleTable({ companyId }: { companyId?: string }) {
  const supabase = await createClient();
  let q = supabase.from('memberships').select('id, user_id, role, company_id, companies(name)').order('created_at', { ascending: false });
  if (companyId) q = q.eq('company_id', companyId);
  const { data: ms } = await q;
  const ids = Array.from(new Set((ms ?? []).map((m) => m.user_id)));
  const { data: profs } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const byId = new Map((profs ?? []).map((p) => [p.id, p]));
  if (!ms?.length) return <p className="mut">No one here yet.</p>;
  return (
    <table>
      <thead><tr><th>Person</th><th>Company</th><th>Role</th></tr></thead>
      <tbody>{ms.map((m) => {
        const p = byId.get(m.user_id);
        const co = Array.isArray(m.companies) ? m.companies[0] : m.companies;
        return (<tr key={m.id}><td>{p?.full_name || p?.email || m.user_id.slice(0, 8)}<div className="mut" style={{ fontSize: 12 }}>{p?.full_name ? p?.email : ''}</div></td><td>{co?.name ?? 'Group (HQ)'}</td><td><span className="tag">{label[m.role] ?? m.role}</span></td></tr>);
      })}</tbody>
    </table>
  );
}
