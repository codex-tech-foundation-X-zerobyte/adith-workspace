import { PageHead, Ring } from './Bits';
import { when } from '@/lib/names';
import ReadingModal from './ReadingModal';

export type ApprovalRow = { id: string; title: string; status: string; company: string; accent: string; by: string; at: string; slug: string; canDecide: boolean; mine: boolean; details?: string | null; note?: string | null };
type Act = (slug: string, id: string) => (fd: FormData) => Promise<void>;

const CHIP: Record<string, string> = { approved: 'var(--ac)', rejected: 'var(--no)', cancelled: 'var(--mut)', pending: 'var(--warn)' };

// The Approvals design: requests on the left (Approve / Reject while open, a status chip once decided), the decided ring and how it works on the right.
export default function ApprovalsView({ rows, sub, approve, reject, withdraw, children }: { rows: ApprovalRow[]; sub: string; approve: Act; reject: Act; withdraw: (slug: string, id: string) => () => Promise<void>; children?: React.ReactNode }) {
  const decided = rows.filter((r) => r.status !== 'pending').length, pct = rows.length ? Math.round((decided / rows.length) * 100) : 0;
  return (
    <>
      <PageHead title="Approvals" sub={sub} right={children} />
      <div className="g2 stg">
        <div className="gl" style={{ padding: '8px 0' }}>
          {rows.length === 0 && <div className="mut" style={{ padding: '22px 24px' }}>No requests yet.</div>}
          {rows.map((a, i) => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '18px 24px', borderTop: i ? '1px solid var(--gb)' : 0, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                {(a.details||a.note)?<ReadingModal compact label="Read request" title={a.title} meta={`${a.company} · ${a.by} · ${when(a.at)}`} status={a.status} body={[a.details,a.note?`## Decision note\n${a.note}`:''].filter(Boolean).join('\n\n')}/>:<div style={{ fontSize: 17, overflowWrap: 'anywhere' }}>{a.title}</div>}
                <div className="mut" style={{ fontSize: 13, marginTop: 4, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><i className="dot" style={{ background: a.accent }} />{a.company} &middot; {a.by} &middot; {when(a.at)}</div>
                {a.details && <p className="mut tsk-clamp" style={{ fontSize: 13, lineHeight: 1.55, margin: '6px 0 0' }}>{a.details}</p>}
                {a.note && a.status !== 'pending' && <p className="mut tsk-clamp" style={{ fontSize: 13, lineHeight: 1.55, margin: '6px 0 0' }}>{a.note}</p>}
              </div>
              {a.status === 'pending' && a.canDecide && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <form action={approve(a.slug, a.id)}><button className="pb pri" style={{ height: 36 }}>Approve</button></form>
                  <form action={reject(a.slug, a.id)}><button className="pb" style={{ height: 36 }}>Reject</button></form>
                </div>)}
              {a.status === 'pending' && !a.canDecide && a.mine && <form action={withdraw(a.slug, a.id)}><button className="pb" style={{ height: 36 }}>Withdraw</button></form>}
              {(a.status !== 'pending' || (!a.canDecide && !a.mine)) && <span className="chip" style={{ color: CHIP[a.status] ?? 'var(--mut)' }}>{a.status === 'pending' ? 'Waiting' : a.status.charAt(0).toUpperCase() + a.status.slice(1)}</span>}
            </div>))}
        </div>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="gl cd" style={{ textAlign: 'center' }}><div className="mono mut">Decided</div><Ring pct={pct} size={150} stroke={5} margin="16px auto 8px" weight={600} /><div className="mut" style={{ fontSize: 14 }}>{decided} of {rows.length} requests decided</div></div>
          <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>How approvals flow</div>
            <div style={{ display: 'grid', gap: 12, fontSize: 14 }}>
              <div style={{ display: 'flex', gap: 12 }}><span className="chip" style={{ color: 'var(--ca)' }}>1</span>Anyone on staff asks</div>
              <div style={{ display: 'flex', gap: 12 }}><span className="chip" style={{ color: 'var(--cb)' }}>2</span>A manager or admin decides</div>
              <div style={{ display: 'flex', gap: 12 }}><span className="chip" style={{ color: 'var(--cc)' }}>3</span>Every decision is recorded</div>
            </div></div>
        </div>
      </div>
    </>
  );
}
