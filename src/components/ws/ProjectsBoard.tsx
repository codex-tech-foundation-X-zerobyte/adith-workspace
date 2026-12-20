import Link from 'next/link';
import ConfirmDelete from './ConfirmDelete';
import { deleteProject } from '@/app/c/[slug]/projects/actions';

export type BoardProject = { id: string; name: string; status: string; done: number; total: number; company: string; accent: string; href: string; due?: string; people?: string[]; slug?: string; returnTo?: string };
const COLS: { key: string; label: string }[] = [{ key: 'planning', label: 'Planning' }, { key: 'active', label: 'Active' }, { key: 'on_hold', label: 'On hold' }, { key: 'done', label: 'Done' }];

// Kanban board from the Projects design: one glass column per status, cards with company dot, title, progress and task count.
export default function ProjectsBoard({ projects }: { projects: BoardProject[] }) {
  return (
    <div className="g4k stg">
      {COLS.map((c) => {
        const items = projects.filter((p) => p.status === c.key);
        return (
          <div key={c.key} className="gl kcol">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px 14px' }}><span style={{ fontSize: 15 }}>{c.label}</span><span className="chip mut">{items.length}</span></div>
            <div style={{ display: 'grid', gap: 12 }}>
              {items.length === 0 && <div className="mut" style={{ fontSize: 13, padding: '8px 6px' }}>Nothing here.</div>}
              {items.map((p) => {
                const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
                return (
                  <div key={p.id} className="kc">
                    <Link href={p.href} style={{ display: 'grid', gap: 10, color: 'inherit', textDecoration: 'none' }}>
                    <div className="mut" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}><i className="dot" style={{ background: p.accent }} />{p.company}</div>
                    <div style={{ fontSize: 16, letterSpacing: '-.01em', overflowWrap: 'anywhere' }}>{p.name}</div>
                    <div className="pg" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} progress`}><i style={{ width: `${pct}%` }} /></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="mut" style={{ fontSize: 12 }}>{p.due ?? `${p.done} of ${p.total} tasks`}</span>
                      <span style={{ display: 'flex' }}>{(p.people ?? []).map((a, i) => <span key={a} className="av" style={{ width: 26, height: 26, marginLeft: i ? -8 : 0 }}>{a}</span>)}</span></div>
                    </Link>
                    {p.slug && <ConfirmDelete action={deleteProject.bind(null, p.slug, p.id, p.returnTo ?? undefined)} what={`project “${p.name}” and its tasks`} style={{ marginTop: 10 }} />}
                  </div>);
              })}
            </div>
          </div>);
      })}
    </div>
  );
}
