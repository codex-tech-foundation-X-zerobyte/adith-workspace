import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { tally } from '@/components/ProjectBits';
import { boardExtras } from '@/lib/boardExtras';
import ProjectsBoard from '@/components/ws/ProjectsBoard';
import { PageHead, StatRow } from '@/components/ws/Bits';
import { createProject, restoreProject } from './actions';
import { DeletedProjects } from '@/components/ws/DeleteProject';

export default async function Projects({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string; deleted?: string; restored?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const [{ data: projects }, { data: tasks }, { data: deleted }] = await Promise.all([
    supabase.from('projects').select('id, name, status, created_at').eq('company_id', company.id).is('deleted_at', null).order('created_at', { ascending: false }),
    supabase.from('tasks').select('project_id, status, due_date, assignee_id').eq('company_id', company.id),
    supabase.from('projects').select('id, name, deleted_at').eq('company_id', company.id).not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
  ]);
  const ex = await boardExtras(supabase, tasks ?? []);
  const t = tally(tasks ?? []), ts = tasks ?? [], today = new Date().toISOString().slice(0, 10);
  const list = (projects ?? []).map((p) => ({ id: p.id, name: p.name, status: p.status, ...ex(p.id), done: t.get(p.id)?.done ?? 0, total: t.get(p.id)?.total ?? 0, company: company.name, accent: company.accent, href: `/c/${slug}/projects/${p.id}`, slug }));
  const done = ts.filter((x) => x.status === 'done').length;
  return (
    <>
      <PageHead title="Projects" sub={`Everything in flight across ${company.name}.`} right={
      <details className="npd" open={!!sp.error}>
        <summary className="pb pri">+ New project</summary>
        <form action={createProject.bind(null, slug)} style={{ display: 'grid', gap: 12, marginTop: 18, maxWidth: 620 }}>
          <label htmlFor="name" className="mut" style={{ fontSize: 13 }}>Project name</label><input id="name" name="name" className="in" required minLength={2} maxLength={140} />
          <label htmlFor="description" className="mut" style={{ fontSize: 13 }}>Description (optional)</label><input id="description" name="description" className="in" maxLength={2000} />
          {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>That did not work. Check the details and your access.</p>}
          <button className="pb pri" type="submit" style={{ width: 'fit-content' }}>Create project</button>
        </form>
      </details>} />
      <StatRow stats={[
        { label: 'Active projects', value: list.filter((p) => p.status === 'active').length }, { label: 'Open tasks', value: ts.length - done },
        { label: 'Overdue', value: ts.filter((x) => x.status !== 'done' && x.due_date && x.due_date < today).length, color: 'var(--no)' }, { label: 'Tasks done', value: ts.length ? `${Math.round((done / ts.length) * 100)}%` : '0%' }]} />
      {sp.deleted && <div role="status" className="gl cd" style={{ marginBottom: 16 }}>Project deleted. It is hidden everywhere and can be restored below from Deleted projects.</div>}
      {sp.restored && <div role="status" className="gl cd" style={{ marginBottom: 16 }}>Project restored.</div>}
      {sp.error === 'delete' && <div role="alert" className="gl cd" style={{ color: 'var(--no)', marginBottom: 16 }}>That did not work. Only this company&rsquo;s own admin can delete or restore its projects, and the name must match exactly.</div>}
      <ProjectsBoard projects={list} />
      <DeletedProjects projects={deleted ?? []} restoreAction={restoreProject.bind(null, slug)} />
    </>
  );
}
