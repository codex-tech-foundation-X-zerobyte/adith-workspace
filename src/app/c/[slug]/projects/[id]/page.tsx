import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { statusLabel } from '@/components/ProjectBits';
import GithubCard from '@/components/GithubCard';
import { PageHead, Ring } from '@/components/ws/Bits';
import { createTask, deleteProject, linkRepo, setProjectStatus, setTaskStatus, unlinkRepo } from '../actions';
import { DeleteProjectCard } from '@/components/ws/DeleteProject';
import { getAccess } from '@/lib/access';
import { shareProject } from '../../../../portal/actions';
import ProjectIntroduction from '@/components/ws/ProjectIntroduction';
import { saveProjectIntroduction } from '../../../../project-intro-actions';

const TASK: Record<string, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };

// The Tasks design, applied to one project: add a task, tick tasks off, see progress. Status, client sharing and GitHub sit beside it.
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ slug, id }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: project } = await supabase.from('projects').select('id, name, description, status, client_visible, github_repo, company_id, deleted_at').eq('id', id).maybeSingle();
  if (!project || project.deleted_at) notFound();
  const access = await getAccess();
  const canDelete = !!access && !!project.company_id && access.adminIds.has(project.company_id);
  const { data: intro } = await supabase.from('project_introductions').select('summary, problem, audience, roadmap, progress_percent, progress_note, lead_name, team, visibility, landing_status').eq('project_id', id).maybeSingle();
  const { data: tasks } = await supabase.from('tasks').select('id, title, status, due_date').eq('project_id', id).order('created_at');
  const list = tasks ?? [], done = list.filter((t) => t.status === 'done').length, pct = list.length ? Math.round((done / list.length) * 100) : 0, today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <Link href={`/c/${slug}/projects`} className="mut" style={{ fontSize: 14, padding: '0 8px' }}>&larr; All projects</Link>
      <PageHead title={project.name} sub={project.description ?? 'No description yet.'}
        right={<form action={setProjectStatus.bind(null, slug, id)} className="seg" aria-label="Project status">{Object.entries(statusLabel).map(([v, l]) => <button key={v} name="status" value={v} className={project.status === v ? 'on' : ''}>{l}</button>)}</form>} />
      {sp.error && <div role="alert" className="gl cd" style={{ color: 'var(--no)' }}>{sp.error === 'repo' ? 'That does not look like a GitHub repository. Use owner/name, for example vercel/next.js.' : 'That did not work. Check your access and try again.'}</div>}
      <div className="g2 stg">
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <form action={createTask.bind(null, slug, id)} className="gl" style={{ display: 'flex', gap: 10, padding: 14, flexWrap: 'wrap' }}>
            <label htmlFor="title" className="sr">New task</label><input id="title" name="title" className="in" style={{ flex: 1, minWidth: 200 }} placeholder="Add a task" required maxLength={200} />
            <input name="due" type="date" className="in" style={{ width: 160 }} aria-label="Due date (optional)" /><button className="pb pri" type="submit">Add task</button>
          </form>
          <div className="gl" style={{ padding: '8px 0' }}>
            <div className="mono mut" style={{ padding: '14px 22px 6px' }}>{project.name} &middot; {list.length} tasks</div>
            {list.length === 0 && <div className="mut" style={{ padding: '10px 22px 18px' }}>No tasks yet.</div>}
            {list.map((t) => (
              <form key={t.id} action={setTaskStatus.bind(null, slug, id, t.id)} className="tr" style={{ gridTemplateColumns: 'auto 1fr auto auto' }}>
                <button name="status" value={t.status === 'done' ? 'todo' : 'done'} className={`ckb${t.status === 'done' ? ' on' : ''}`} aria-label={t.status === 'done' ? `Reopen ${t.title}` : `Mark ${t.title} done`}>{t.status === 'done' ? '✓' : ''}</button>
                <span style={{ textDecoration: t.status === 'done' ? 'line-through' : 'none', color: t.status === 'done' ? 'var(--mut)' : 'var(--ink)', overflowWrap: 'anywhere' }}>{t.title}{t.due_date && <span className="mut" style={{ fontSize: 12, marginLeft: 10, color: t.status !== 'done' && t.due_date < today ? 'var(--no)' : undefined }}>due {t.due_date}</span>}</span>
                {t.status === 'todo' ? <button name="status" value="doing" className="pill2">Start</button> : <span />}
                <span className="chip" style={{ color: t.status === 'done' ? 'var(--ac)' : t.status === 'doing' ? 'var(--ca)' : 'var(--mut)' }}>{TASK[t.status]}</span>
              </form>))}
          </div>
        </div>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="gl cd" style={{ textAlign: 'center' }}><div className="mono mut">Progress</div><Ring pct={pct} /><div className="mut" style={{ fontSize: 14 }}>{done} of {list.length} tasks done</div></div>
          <div className="gl cd"><div className="mono mut" style={{ marginBottom: 10 }}>Client access</div>
            <p className="mut" style={{ fontSize: 14, margin: '0 0 12px' }}>{project.client_visible ? 'Clients see its name, status and progress, never the tasks.' : 'Clients cannot see this project.'}</p>
            <form action={shareProject.bind(null, slug, id, !project.client_visible)}><button className="pb">{project.client_visible ? 'Stop sharing' : 'Share with clients'}</button></form></div>
          <div className="gl cd"><div className="mono mut" style={{ marginBottom: 6 }}>GitHub</div>
            {project.github_repo ? (<><GithubCard repo={project.github_repo} /><form action={unlinkRepo.bind(null, slug, id)} style={{ marginTop: 12 }}><button className="pb">Unlink repository</button></form></>) : (
              <form action={linkRepo.bind(null, slug, id)} style={{ display: 'grid', gap: 10, marginTop: 8 }}>
                <label htmlFor="repo" className="mut" style={{ fontSize: 13 }}>Link a repository (owner/name or its GitHub address)</label>
                <input id="repo" name="repo" className="in" placeholder="your-org/your-repo" required maxLength={200} /><button className="pb" type="submit" style={{ width: 'fit-content' }}>Link</button></form>)}
          </div>
          <ProjectIntroduction intro={intro} canWrite={!!access && !!project.company_id && access.writeIds.has(project.company_id)} isGroupOwner={!!access?.isGroupOwner} action={saveProjectIntroduction.bind(null, `/c/${slug}/projects/${id}`, id)} />
          {canDelete && <DeleteProjectCard action={deleteProject.bind(null, slug, id)} name={project.name} taskCount={list.length} scopeLabel="this company" />}
        </div>
      </div>
    </>
  );
}
