import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PageHead } from '@/components/ws/Bits';
import { DeleteProjectCard } from '@/components/ws/DeleteProject';
import { getAccess } from '@/lib/access';
import { createHqProjectTask, deleteHqProject, setHqProjectStatus } from '../actions';
import ProjectIntroduction from '@/components/ws/ProjectIntroduction';
import { saveProjectIntroduction } from '../../../project-intro-actions';

export default async function HqProjectDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params, sp = await searchParams;
  const supabase = await createClient();
  const { data: project } = await supabase.from('projects')
    .select('id, name, description, status, github_repo, deleted_at').eq('id', id).eq('scope', 'general').maybeSingle();
  if (!project || project.deleted_at) notFound();
  const access = await getAccess();
  const { data: intro } = await supabase.from('project_introductions').select('summary, problem, audience, roadmap, progress_percent, progress_note, lead_name, team, visibility, landing_status').eq('project_id', id).maybeSingle();
  const { data: tasks } = await supabase.from('tasks')
    .select('id, title, status, due_date').eq('project_id', id).order('created_at');
  return (
    <>
      <PageHead title={project.name} sub="HQ project — run by the co-founders together." />
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. Try again.</p>}
      <p><Link href="/hq/projects">Back to HQ projects</Link></p>
      <div className="gl cd" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
        {project.description && <div style={{ lineHeight: 1.6 }}><RichText text={project.description} /></div>}
        <form action={setHqProjectStatus.bind(null, id)} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <label>Status
            <select name="status" defaultValue={project.status} style={{ marginLeft: 8 }}>
              <option value="planning">Planning</option><option value="active">Active</option>
              <option value="on_hold">On hold</option><option value="done">Done</option>
            </select></label>
          <button className="pb" type="submit">Save status</button>
        </form>
      </div>
      {access?.isGroupOwner && (
        <div style={{ marginBottom: 16 }}>
          <DeleteProjectCard action={deleteHqProject.bind(null, id)} name={project.name} taskCount={(tasks ?? []).length} scopeLabel="HQ" />
        </div>)}
      <div style={{ marginBottom: 16 }}><ProjectIntroduction intro={intro} canWrite={!!access?.isHq} isGroupOwner={!!access?.isGroupOwner} action={saveProjectIntroduction.bind(null, `/hq/projects/${id}`, id)} /></div>
      <div className="gl cd" style={{ display: 'grid', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 18 }}>Tasks</h3>
        {(tasks ?? []).length === 0 && <p className="mut" style={{ margin: 0 }}>No tasks yet.</p>}
        {(tasks ?? []).map((t) => (
          <div key={t.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--gb)', paddingTop: 10 }}>
            <span style={{ flex: 1, minWidth: 180 }}>{t.title}</span>
            <span className="chip">{t.status}</span>
            {t.due_date && <span className="mut">Due {t.due_date}</span>}
          </div>))}
        <form action={createHqProjectTask.bind(null, id)} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input name="title" required maxLength={200} placeholder="New task" aria-label="Task title" style={{ flex: 1, minWidth: 200 }} />
          <input name="due" type="date" aria-label="Due date" />
          <button className="pb pri" type="submit">Add task</button>
        </form>
      </div>
    </>
  );
}
