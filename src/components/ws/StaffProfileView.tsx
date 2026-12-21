import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { PageHead, StatRow, Ring } from './Bits';
import Avatar from './Avatar';
import type { StaffProfile } from '@/lib/staffProfile';

const LABEL: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group admin', company_admin: 'Company admin', manager: 'Manager', member: 'Member', client: 'Client', vendor: 'Vendor' };
const STATUS: Record<string, string> = { todo: 'To do', doing: 'Doing', in_progress: 'Doing', done: 'Done' };

// One person: who they are, how loaded they are, and what is on their plate. Same cards and chips as People and Tasks.
export default function StaffProfileView({ p, back, children }: { p: StaffProfile; back: string; children?: React.ReactNode }) {
  const open = p.tasks.length, total = open + p.done, load = total ? Math.round((open / total) * 100) : 0;
  const today = new Date().toISOString().slice(0, 10);
  const since = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(new Date(p.since));
  const base = p.slug ? `/c/${p.slug}` : '/hq';
  return (
    <>
      <div style={{ padding: '0 8px' }}><Link href={back} className="mut" style={{ fontSize: 14, textDecoration: 'none' }}>← All people</Link></div>
      <PageHead title={p.name} sub={`${p.jobTitle ? `${p.jobTitle} · ` : ''}${LABEL[p.role] ?? p.role} at ${p.company}${p.departments.length ? ` · ${p.departments.join(', ')}` : ''}.`}
        right={<div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {p.email && <a className="pb" href={`mailto:${p.email}`}>Email</a>}
          <Link className="pb pri" href={p.slug ? `${base}/chat` : '/hq/messages'}>Message</Link></div>} />
      <StatRow stats={[{ label: 'Open tasks', value: open }, { label: 'Completed tasks', value: p.done }, { label: 'Check-ins (30 days)', value: p.attendance.checkins30 }, { label: 'Achievements', value: p.achievements.length }]} />
      {children}
      <div className="g2 stg" style={{ alignItems: 'start' }}>
        <div className="gl" style={{ overflow: 'hidden' }}>
          <div className="mono mut" style={{ padding: '18px 22px 12px', fontSize: 11 }}>Open tasks</div>
          {p.tasks.length === 0 && <div className="mut" style={{ padding: '4px 22px 22px' }}>Nothing assigned right now.</div>}
          {p.tasks.map((t) => (
            <Link key={t.id} href={`${base}/projects/${t.projectId}`} className="fr" style={{ gridTemplateColumns: '1fr auto auto', textDecoration: 'none', padding: '13px 22px' }}>
              <span><div>{t.title}</div>{t.project && <div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{t.project}</div>}</span>
              <span className="mut" style={{ fontSize: 12, color: t.due && t.due < today ? 'var(--no)' : undefined }}>{t.due ? `due ${t.due}` : ''}</span>
              <span className="chip">{STATUS[t.status] ?? t.status}</span>
            </Link>))}
          {p.actions.length > 0 && <div className="mono mut" style={{ padding: '18px 22px 12px', fontSize: 11, borderTop: '1px solid var(--gb)' }}>Meeting action items</div>}
          {p.actions.map((a) => (
            <Link key={a.id} href={`${base}/meetings?m=${a.meetingId}`} className="fr" style={{ gridTemplateColumns: '1fr auto', textDecoration: 'none', padding: '13px 22px' }}>
              <span>{a.title}</span><span className="mut" style={{ fontSize: 12, color: a.due && a.due < today ? 'var(--no)' : undefined }}>{a.due ? `due ${a.due}` : ''}</span>
            </Link>))}
          {p.completed.length > 0 && <div className="mono mut" style={{ padding: '18px 22px 12px', fontSize: 11, borderTop: '1px solid var(--gb)' }}>Recently completed</div>}
          {p.completed.map((t) => (
            <div key={t.id} className="fr" style={{ gridTemplateColumns: '1fr auto', padding: '13px 22px' }}>
              <span>{t.title}{t.project && <div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{t.project}</div>}</span>
              <span className="chip">Done</span>
            </div>))}
        </div>
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="gl cd" style={{ textAlign: 'center' }}>
            <span style={{ display: 'grid', placeItems: 'center' }}><Avatar name={p.name} url={p.avatarUrl} size={72} /></span>
            <div style={{ fontSize: 20, marginTop: 12 }}>{p.name}</div>
            <div className="mut" style={{ fontSize: 13 }}>{p.workerId ? `${p.workerId} · ` : ''}{p.email}</div>
            {p.bio && <div className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '10px 0 0' }}><RichText text={p.bio} /></div>}
          </div>
          <div className="gl cd" style={{ textAlign: 'center' }}>
            <div className="mono mut">Workload</div>
            <Ring pct={load} size={124} />
            <div className="mut" style={{ fontSize: 13 }}>{open} of {total} assigned tasks still open</div>
          </div>
          <div className="gl cd">
            <div className="mono mut">Details</div>
            <dl style={{ margin: '14px 0 0', display: 'grid', gap: 10, fontSize: 14 }}>
              {[['Role', LABEL[p.role] ?? p.role], ['Company', p.company], ['Departments', p.departments.join(', ') || 'None'], ['Status', p.presence], ...(p.focus ? [['Focus', p.focus]] : []), ...(p.location ? [['Location', p.location]] : []), ...(p.phone ? [['Phone', p.phone]] : []), ['Daily reports (30 days)', String(p.attendance.reports30)], ['Extra hours (30 days, not paid hourly)', `${Math.floor(p.attendance.extraMinutes30 / 60)}h ${String(p.attendance.extraMinutes30 % 60).padStart(2, '0')}m`], ['On the team since', since]].map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><dt className="mut">{k}</dt><dd style={{ margin: 0 }}>{v}</dd></div>)}
            </dl>
          </div>
          {(p.bio || p.skills) && <div className="gl cd"><div className="mono mut">About</div>{p.bio && <div style={{ fontSize: 14, lineHeight: 1.6 }}><RichText text={p.bio} /></div>}{p.skills && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>{p.skills.split(',').map((x) => x.trim()).filter(Boolean).map((x) => <span key={x} className="chip">{x}</span>)}</div>}</div>}
          {p.projects.length > 0 && <div className="gl cd"><div className="mono mut">Projects</div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>{p.projects.map((x) => <span key={x} className="chip">{x}</span>)}</div></div>}
          <div className="gl cd"><div className="mono mut">Achievements</div>
            {p.achievements.length === 0 && <p className="mut" style={{ fontSize: 14 }}>No achievements recorded yet.</p>}
            {p.achievements.map((a) => <div key={a.id} style={{ marginTop: 12 }}><div style={{ fontSize: 15 }}>{a.title}</div>{a.description && <div className="mut" style={{ fontSize: 13, marginTop: 2 }}><RichText text={a.description} /></div>}<div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(a.awardedAt))}</div></div>)}
          </div>
        </div>
      </div>
    </>
  );
}
