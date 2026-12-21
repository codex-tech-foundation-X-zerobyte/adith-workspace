import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { PageHead, initials } from '@/components/ws/Bits';
import { inboxItems, ago, type InboxKind } from '@/lib/inboxData';
import { decideFromInbox } from './actions';

const FILTERS = ['All', 'Approvals', 'Requests', 'Messages'] as const;
const KIND_COLOR: Record<InboxKind, string> = { Approval: 'var(--ac)', Request: 'var(--cc)', Message: 'var(--ca)', Application: 'var(--cb)' };

// Inbox (design view 11): one list of what needs a person, and the selected item beside it.
export default async function Inbox({ searchParams }: { searchParams: Promise<{ f?: string; i?: string; error?: string }> }) {
  const sp = await searchParams, all = await inboxItems();
  const f = (FILTERS as readonly string[]).includes(sp.f ?? '') ? sp.f! : 'All';
  const list = f === 'All' ? all : all.filter((x) => x.filter === f);
  const sel = list.find((x) => x.key === sp.i) ?? list[0];
  const href = (key?: string, filter = f) => `/hq/messages?f=${filter}${key ? `&i=${key}` : ''}`;
  return (
    <>
      <PageHead title="Inbox" sub="Approvals, client requests, contact messages and job applications in one place." />
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That decision did not go through. Check your access and try again.</p>}
      <div className="stg inb">
        <div className="gl" style={{ padding: '6px 0', overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 8, padding: '14px 18px', flexWrap: 'wrap' }}>
            {FILTERS.map((l) => <Link key={l} href={href(undefined, l)} className={`pill2${l === f ? ' on' : ''}`}>{l}</Link>)}
          </div>
          {list.length === 0 && <div className="mut" style={{ padding: '14px 18px 20px' }}>Nothing here right now.</div>}
          {list.map((m) => (
            <Link key={m.key} href={href(m.key)} className={`fr${sel?.key === m.key ? ' on' : ''}`} style={{ gridTemplateColumns: '38px 1fr auto', padding: '14px 18px', textDecoration: 'none' }}>
              <span className="av" style={{ background: `color-mix(in srgb, ${m.accent} 24%, transparent)` }}>{initials(m.from)}</span>
              <span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</span>{m.attention && <i className="dot" style={{ background: 'var(--ac)' }} aria-label="Needs action" />}</div>
                <div className="mut" style={{ fontSize: 13, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.preview}</div>
              </span>
              <span className="mut" style={{ fontSize: 12 }}>{ago(m.when)}</span>
            </Link>))}
        </div>
        {sel && (
          <div className="gl cd" style={{ padding: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="chip" style={{ color: KIND_COLOR[sel.kind] }}>{sel.kind}</span>
              <span className="mut" style={{ fontSize: 13 }}>{ago(sel.when)} ago</span>
            </div>
            <h3 style={{ fontSize: 26, margin: '18px 0 8px' }}>{sel.title}</h3>
            <div className="mut" style={{ fontSize: 14 }}>From {sel.from}{sel.email ? ` (${sel.email})` : ''} · {sel.company}</div>
            <div className="mut" style={{ fontSize: 16, lineHeight: 1.7, margin: '22px 0 28px' }}><RichText text={sel.body} /></div>
            {sel.extra && <p className="mut" style={{ fontSize: 14, margin: '-10px 0 24px' }}>{sel.extra}</p>}
            {sel.kind === 'Approval' && sel.status === 'pending' && sel.approvalId && (
              <form style={{ display: 'grid', gap: 12 }}>
                <input name="note" maxLength={1000} placeholder="Note for the requester (optional)" aria-label="Note for the requester" />
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="pb pri" formAction={decideFromInbox.bind(null, sel.approvalId, 'approved')}>Approve</button>
                  <button className="pb" formAction={decideFromInbox.bind(null, sel.approvalId, 'rejected')}>Reject</button>
                </div>
              </form>)}
            {sel.kind === 'Approval' && sel.status !== 'pending' && <span className="chip" style={{ color: 'var(--ac)' }}>✓ {sel.status === 'approved' ? 'Approved' : 'Rejected'}{sel.note ? ` · ${sel.note}` : ''}</span>}
            {sel.kind === 'Request' && sel.href && <Link href={sel.href} className="pb pri">Open request</Link>}
            {(sel.kind === 'Message' || sel.kind === 'Application') && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {sel.email && <a className="pb pri" href={`mailto:${sel.email}?subject=${encodeURIComponent('Re: ' + sel.title)}`}>Reply by email</a>}
                {sel.cv && <a className="pb" href={`/hq/messages/cv?p=${encodeURIComponent(sel.cv)}`}>Download CV</a>}
              </div>)}
          </div>)}
      </div>
    </>
  );
}
