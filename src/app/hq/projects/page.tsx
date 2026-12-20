import { createClient } from '@/lib/supabase/server';
import { tally } from '@/components/ProjectBits';
import { boardExtras } from '@/lib/boardExtras';
import ProjectsBoard from '@/components/ws/ProjectsBoard';
import { PageHead, StatRow } from '@/components/ws/Bits';

export default async function HqProjects() {
  const supabase = await createClient();
  const [{ data: projects }, { data: tasks }] = await Promise.all([
    supabase.from('projects').select('id, name, status, companies(slug, name, accent)').order('created_at', { ascending: false }),
    supabase.from('tasks').select('project_id, status, due_date, assignee_id'),
  ]);
  const ex = await boardExtras(supabase, tasks ?? []);
  const t = tally(tasks ?? []), ts = tasks ?? [], today = new Date().toISOString().slice(0, 10);
  const list = (projects ?? []).map((p) => { const co = (Array.isArray(p.companies) ? p.companies[0] : p.companies) as { slug: string; name: string; accent: string } | null; return { id: p.id, name: p.name, status: p.status, ...ex(p.id), done: t.get(p.id)?.done ?? 0, total: t.get(p.id)?.total ?? 0, company: co?.name ?? '', accent: co?.accent ?? 'var(--ac)', href: co ? `/c/${co.slug}/projects/${p.id}` : '#', slug: co?.slug, returnTo: '/hq/projects' }; });
  const done = ts.filter((x) => x.status === 'done').length;
  return (
    <>
      <PageHead title="Projects" sub="Everything in flight across the group." />
      <StatRow stats={[
        { label: 'Active projects', value: list.filter((p) => p.status === 'active').length }, { label: 'Open tasks', value: ts.length - done },
        { label: 'Overdue', value: ts.filter((x) => x.status !== 'done' && x.due_date && x.due_date < today).length, color: 'var(--no)' }, { label: 'Tasks done', value: ts.length ? `${Math.round((done / ts.length) * 100)}%` : '0%' }]} />
      <ProjectsBoard projects={list} />
    </>
  );
}
