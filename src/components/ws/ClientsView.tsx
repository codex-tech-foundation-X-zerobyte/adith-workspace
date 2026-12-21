import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageHead, initials } from './Bits';
import { resetClientPassword, revokeClient, setClientAccess } from '@/app/clients-actions';
import CopyText from '@/components/CopyText';
import type { ClientRow, ClientPreview } from '@/lib/clientsData';

const STATUS: Record<string, string> = { planning: 'Planning', active: 'Active', on_hold: 'On hold', done: 'Done', open: 'Open', in_progress: 'In progress', closed: 'Closed' };

// Client portal (design view 13): clients on the left, and a preview of what the selected client sees on the right.
export default function ClientsView({ base, rows, sel, preview, flash, invite }: { base: string; rows: ClientRow[]; sel?: ClientRow; preview: ClientPreview | null; flash?: ReactNode; invite: ReactNode }) {
  const since = sel ? new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(new Date(sel.since)) : '';
  return (
    <>
      <PageHead title="Client portal" sub="External clients with their own access boundary." />
      {flash}
      <div className="stg cpg2">
        <div className="gl" style={{ padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 8px 12px' }}><span className="mono mut">Clients</span>{invite}</div>
          {rows.length === 0 && <div className="mut" style={{ padding: '8px 10px 14px', fontSize: 14 }}>No clients yet. Invite the first one.</div>}
          {rows.map((c) => (
            <Link key={c.id} href={`${base}?c=${c.id}`} className={`fo${sel?.id === c.id ? ' on' : ''}`} style={{ padding: 12, textDecoration: 'none' }}>
              <span className="av">{initials(c.name)}</span>
              <span style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</div><div style={{ fontSize: 12 }}>{c.company}{c.clientId ? ` · ${c.clientId}` : ''}{c.disabled ? ' · Disabled' : ''}</div></span>
              <i className="dot" style={{ background: c.accent }} />
            </Link>))}
        </div>
        {sel && preview && (
          <div className="gl cd" style={{ padding: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div><div className="mono mut">Portal preview</div><h3 style={{ fontSize: 28, marginTop: 10 }}>{sel.name}</h3><div className="mut" style={{ fontSize: 13, marginTop: 4 }}>{sel.email}</div>
                {sel.clientId && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}><span className="mut" style={{ fontSize: 13 }}>Client ID</span><input readOnly value={sel.clientId} aria-label="Client ID" style={{ flex: '0 1 220px', marginBottom: 0, fontFamily: 'monospace' }} /><CopyText text={sel.clientId} label="Copy ID" />{sel.disabled && <span className="chip" style={{ color: 'var(--no)' }}>Access disabled</span>}</div>}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <span className="chip mut">Client since {since}</span>
                <form action={resetClientPassword.bind(null, base, sel.userId)}><button className="pb" style={{ height: 34 }} type="submit">Reset password link</button></form>
                <form action={setClientAccess.bind(null, base, sel.userId, sel.companyId, sel.disabled)}><button className="pb" style={{ height: 34, color: sel.disabled ? 'var(--ac)' : 'var(--no)' }} type="submit">{sel.disabled ? 'Enable access' : 'Disable access'}</button></form>
                <details className="npd">
                  <summary className="pb" style={{ height: 34 }}>Revoke</summary>
                  <form action={revokeClient.bind(null, base, sel.id)} className="npf" style={{ display: 'grid', gap: 10 }}>
                    <p className="mut" style={{ margin: 0, fontSize: 13 }}>{sel.name} will lose access to {sel.company} straight away.</p>
                    <button className="pb" style={{ color: 'var(--no)' }} type="submit">Yes, revoke access</button>
                  </form>
                </details>
              </div>
            </div>
            <div className="mono mut" style={{ margin: '26px 0 14px' }}>Shared projects</div>
            {preview.projects.length === 0 ? <div className="mut" style={{ fontSize: 14 }}>No projects are shared with clients of {sel.company} yet. Turn on client access on a project.</div> : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
                {preview.projects.map((m) => (
                  <div key={m.id}>
                    <div className="pg" style={{ height: 6 }}><i style={{ width: `${m.total ? Math.round((m.done / m.total) * 100) : 0}%` }} /></div>
                    <div style={{ fontSize: 14, marginTop: 10 }}>{m.name}</div>
                    <div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{STATUS[m.status] ?? m.status} · {m.done}/{m.total} tasks</div>
                  </div>))}
              </div>)}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16, marginTop: 28 }}>
              <div style={{ padding: 18, borderRadius: 18, background: 'var(--gh)', border: '1px solid var(--gb)' }}>
                <div className="mono mut" style={{ marginBottom: 12 }}>Shared files</div>
                <div style={{ display: 'grid', gap: 10, fontSize: 14 }}>
                  {preview.files.map((f) => <Link key={f.id} href={`/c/${sel.slug}/documents/${f.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{f.title}</Link>)}
                  {preview.files.length === 0 && <span className="mut">Nothing shared yet.</span>}
                </div>
              </div>
              <div style={{ padding: 18, borderRadius: 18, background: 'var(--gh)', border: '1px solid var(--gb)' }}>
                <div className="mono mut" style={{ marginBottom: 12 }}>Latest request</div>
                {preview.latest ? <Link href={`/c/${sel.slug}/requests/${preview.latest.id}`} style={{ color: 'inherit', textDecoration: 'none' }}><div style={{ fontSize: 14, lineHeight: 1.6 }}>{preview.latest.title}</div><span className="chip" style={{ marginTop: 8 }}>{STATUS[preview.latest.status] ?? preview.latest.status}</span></Link>
                  : <div className="mut" style={{ fontSize: 14 }}>This client has not sent a request yet.</div>}
              </div>
            </div>
          </div>)}
      </div>
    </>
  );
}
