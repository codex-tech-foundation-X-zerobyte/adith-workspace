import type { ReactNode } from 'react';
import { RichText } from '@/components/Markdown';
import Link from 'next/link';
import { PageHead, Ring, initials } from './Bits';
import type { DeptGroup } from '@/lib/departmentsData';

// Department cards grouped by company, then the group's shared services (design view 10).
export default function DepartmentsView({ scopeLabel, groups, shared, children }: { scopeLabel: string; groups: DeptGroup[]; shared: string[]; children?: ReactNode }) {
  return (
    <>
      <PageHead title="Departments" sub={`Teams and heads for ${scopeLabel}, plus the services the group shares.`} right={children} />
      {groups.length === 0 && <div className="gl cd mut stg">No departments yet. An admin can add the first one.</div>}
      {groups.map((g) => (
        <div key={g.slug} className="stg">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '8px 8px 14px' }}><i className="dot" style={{ background: g.accent }} /><span className="mono mut">{g.company}</span></div>
          <div className="g3">
            {g.items.map((d) => (
              <div key={d.id} className="gl cd">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <h3 style={{ fontSize: 22 }}>{d.name}</h3>
                  <Ring pct={d.workload} size={46} stroke={6} margin="0" label="" />
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 22 }}>
                  <span className="av">{d.head ? initials(d.head) : '–'}</span>
                  <div><div style={{ fontSize: 14 }}>{d.head || 'No head assigned'}</div><div className="mut" style={{ fontSize: 12 }}>Head of department</div></div>
                </div>
                {(d.tagline || d.description) && <div className="mut" style={{ fontSize: 13, lineHeight: 1.55, margin: '14px 0 0' }}><RichText text={d.tagline || d.description} /></div>}
                <div className="mut" style={{ fontSize: 13, marginTop: 18 }}>{d.people} {d.people === 1 ? 'person' : 'people'} · {d.workload}% workload · {d.tools.length} tools</div>
                {d.members.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>{d.members.map((m) => <Link key={m.membershipId} href={`${m.slug ? `/c/${m.slug}` : '/hq'}/people/${m.membershipId}`} className="chip" style={{ textDecoration: 'none' }}>{m.name}{m.isAdmin ? ' · admin' : ''}</Link>)}</div>}
                {g.slug && <Link href={`/c/${g.slug}/department?d=${d.id}`} className="pb" style={{ marginTop: 18, textDecoration: 'none', height: 36, padding: '0 16px', fontSize: 13 }}>Open department</Link>}
              </div>))}
          </div>
        </div>))}
      <div className="gl cd stg">
        <div className="mono mut">Shared by the group</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
          {shared.map((x) => <span key={x} className="chip" style={{ color: 'var(--ac)', padding: '8px 14px', fontSize: 12 }}>{x}</span>)}
          {shared.length === 0 && <span className="mut" style={{ fontSize: 14 }}>No shared services entered yet. HQ adds them under Website, Services.</span>}
        </div>
      </div>
    </>
  );
}
