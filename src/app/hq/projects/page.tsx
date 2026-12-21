import { createClient } from '@/lib/supabase/server';
import { tally } from '@/components/ProjectBits';
import { boardExtras } from '@/lib/boardExtras';
import ProjectsBoard from '@/components/ws/ProjectsBoard';
import { PageHead, StatRow } from '@/components/ws/Bits';
import { createHqProject, restoreHqProject } from './actions';
import { DeletedProjects } from '@/components/ws/DeleteProject';

// HQ projects are only the general ones the co-founders run together
// (Samuel, 21 Dec 2026). Company projects live inside their company and
// do not list here — entering that company shows them, read-only for a
// co-founder without write access (Batch B).
export default async function HqProjects({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string; restored?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: projects }, { data: tasks }, { data: deleted }] = await Promise.all([
    supabase.from('projects').select('id, name, status').eq('scope', 'general').is('deleted_at', null).order('created_at', { ascending: false }),
    supabase.from('tasks').select('project_id, status, due_date, assignee_id').is('company_id', null),
    supabase.from('projects').select('id, name, deleted_at').eq('scope', 'general').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
  ]);
  const ex = await boardExtras(supabase, tasks ?? []);
  const t = tally(tasks ?? []), ts = tasks ?? [], today = new Date().toISOString().slice(0, 10);
  const list = (projects ?? []).map((p) => ({ id: p.id, name: p.name, status: p.status, ...ex(p.id), done: t.get(p.id)?.done ?? 0, total: t.get(p.id)?.total ?? 0, company: 'ADITH HQ', accent: 'var(--ac)', href: `/hq/projects/${p.id}` }));
  const done = ts.filter((x) => x.status === 'done').length;
  return (
    <>
      <PageHead title="Projects" sub="HQ projects the co-founders run together. Each company's own projects live inside that company." />
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. Check the name and try again.</p>}
      <StatRow stats={[
        { label: 'Active HQ projects', value: list.filter((p) => p.status === 'active').length }, { label: 'Open tasks', value: ts.length - done },
        { label: 'Overdue', value: ts.filter((x) => x.status !== 'done' && x.due_date && x.due_date < today).length, color: 'var(--no)' }, { label: 'Tasks done', value: ts.length ? `${Math.round((done / ts.length) * 100)}%` : '0%' }]} />
      <details className="gl cd" style={{ marginBottom: 16 }}>
        <summary className="pb pri">+ New HQ project</summary>
        <form action={createHqProject} style={{ display: 'grid', gap: 12, marginTop: 18, maxWidth: 620 }}>
          <label>Project name<input name="name" required minLength={2} maxLength={140} placeholder="e.g. ADITH launch" /></label>
          <label>Description<textarea name="description" rows={3} maxLength={2000} placeholder="What the co-founders are building together" /></label>
          <button className="pb pri" type="submit" style={{ justifySelf: 'start' }}>Create HQ project</button>
        </form>
      </details>
      {list.length === 0 && (
        <div className="gl cd" style={{ marginBottom: 16 }}>
          <p style={{ margin: 0 }}>No HQ projects yet. Company projects are not shown here — open a company to see its own projects.</p>
        </div>)}
      {sp.deleted && <div role="status" className="gl cd" style={{ marginBottom: 16 }}>Project deleted. It is hidden everywhere and can be restored below from Deleted projects.</div>}
      {sp.restored && <div role="status" className="gl cd" style={{ marginBottom: 16 }}>Project restored.</div>}
      {sp.error === 'delete' && <div role="alert" className="gl cd" style={{ color: 'var(--no)', marginBottom: 16 }}>That did not work. Only the group owner can delete or restore HQ projects, and the name must match exactly.</div>}
      <ProjectsBoard projects={list} />
      <DeletedProjects projects={deleted ?? []} restoreAction={restoreHqProject} />
    </>
  );
}
