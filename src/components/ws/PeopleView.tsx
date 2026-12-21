import Link from 'next/link';
import { PageHead, StatRow } from './Bits';
import Avatar from './Avatar';

export type PersonRow = { id: string; name: string; email: string; role: string; company: string; accent: string; dept: string; workerId?: string; avatarUrl?: string | null; userId?: string; open: number; total: number; slug: string; since: string };
const LABEL: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group admin', company_admin: 'Company admin', manager: 'Manager', member: 'Member', client: 'Client', vendor: 'Vendor' };
const load = (p: PersonRow) => (p.total ? Math.round((p.open / p.total) * 100) : 0);

// People design: stat cards, then Person, Company, Department, Workload (ring and %), Status and a Message button.
// Workload is the share of a person's assigned tasks that are still open. Status shows the person's role, because there is no presence data.
export default function PeopleView({ title, sub, rows, openRoles, children }: { title: string; sub: string; rows: PersonRow[]; openRoles: number; children?: React.ReactNode }) {
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + load(r), 0) / rows.length) : 0;
  return (
    <>
      <PageHead title={title} sub={sub} right={children} />
      <StatRow stats={[{ label: 'People', value: rows.length }, { label: 'Admins and managers', value: rows.filter((r) => /admin|owner|manager/.test(r.role)).length }, { label: 'Avg workload', value: `${avg}%` }, { label: 'Open roles', value: openRoles }]} />
      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div className="tr mono mut" style={{ borderTop: 0, fontSize: 11}}><span>Person</span><span className="hm">Company</span><span className="hm">Department</span><span>Workload</span><span className="hm">Status</span><span></span></div>
        {rows.length === 0 && <div className="mut" style={{ padding: '18px 22px' }}>No one here yet.</div>}
        {rows.map((p) => { const l = load(p); return (
          <div key={p.id} className="tr">
            <Link href={`${p.slug ? `/c/${p.slug}` : '/hq'}/people/${p.id}`} aria-label={`${p.name}, open profile`} style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0, color: 'inherit', textDecoration: 'none' }}><Avatar name={p.name} url={p.avatarUrl} size={34} /><span style={{ minWidth: 0 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div><div className="mut" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.workerId ? `${p.workerId} · ` : ''}{p.email}</div></span></Link>
            <span className="hm"><span className="chip" style={{ color: p.accent }}>{p.company}</span></span>
            <span className="hm mut">{p.dept || 'None'}</span>
            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <svg width="34" height="34" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="22" fill="none" style={{ stroke: 'var(--tx)' }} strokeWidth="7" /><circle className="rgc" cx="28" cy="28" r="22" fill="none" strokeWidth="7" strokeLinecap="round" pathLength="100" transform="rotate(-90 28 28)" strokeDasharray={`${l} 100`} style={{ stroke: l > 85 ? 'var(--warn)' : 'var(--ac)' }} /></svg>{l}%</span>
            <span className="hm" style={{ color: /admin|owner/.test(p.role) ? 'var(--ac)' : 'var(--mut)' }}>{LABEL[p.role] ?? p.role}</span>
            <Link className="pb" href={p.slug ? `/c/${p.slug}/chat` : '/hq/messages'} style={{ height: 34, padding: '0 14px', fontSize: 13 }}>Message</Link>
          </div>); })}
      </div>
    </>
  );
}
