import { createClient } from '@/lib/supabase/server';
import OverviewView from '@/components/ws/OverviewView';
import { approveRequest } from '../overview-actions';
import { dayLabels, feedFrom, firstName, taskSegs } from '@/lib/overviewData';

type M = { company_id: string; slug: string; name: string; accent: string; people: number; active_projects: number; tasks_open: number; tasks_done: number; tasks_overdue: number; approvals_pending: number };
const sum = (rows: M[], k: keyof M) => rows.reduce((s, r) => s + (r[k] as number), 0);

export default async function Hq() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const nowIso = new Date().toISOString();
  const [{ data: m }, { data: act }, { data: prof }, { data: mt }, { data: aps }, { data: log }, { count: todo }, { count: doing }, { count: done }] = await Promise.all([
    supabase.rpc('hq_company_metrics'), supabase.rpc('hq_daily_activity', { p_days: 14 }),
    supabase.from('profiles').select('full_name').eq('id', user!.id).maybeSingle(),
    supabase.from('meetings').select('id, title, starts_at, duration_min, location, scope, companies(slug, name)').gte('starts_at', new Date(Date.now() - 3600000).toISOString()).order('starts_at').limit(5),
    supabase.from('approvals').select('id, title, requested_by, companies(slug, accent)').eq('status', 'pending').order('created_at').limit(3),
    supabase.from('audit_log').select('id, action, created_at, metadata').order('created_at', { ascending: false }).limit(6),
    supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('status', 'todo'),
    supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('status', 'doing'),
    supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('status', 'done'),
  ]);
  const rows = (m ?? []) as M[];
  const co = (c: unknown) => (Array.isArray(c) ? c[0] : c) as { slug: string; name: string; accent: string } | undefined;
  const next = (mt ?? []).find((x) => new Date(x.starts_at).getTime() + x.duration_min * 60000 >= Date.now());
  const days = ((act ?? []) as { events: number }[]).map((d) => d.events);
  const d = sum(rows, 'tasks_done'), o = sum(rows, 'tasks_open'), pct = d + o ? Math.round((d / (d + o)) * 100) : 0;
  void nowIso;
  return (
    <OverviewView
      first={firstName(prof?.full_name, user?.email)} scopeText="the group"
      stats={[
        { label: 'Companies', value: String(rows.length), sub: `${sum(rows, 'people')} people across the group` },
        { label: 'Active projects', value: String(sum(rows, 'active_projects')), sub: 'in flight right now' },
        { label: 'Open tasks', value: String(o), sub: `${sum(rows, 'tasks_overdue')} overdue` },
        { label: 'Task completion', value: `${pct}%`, ring: pct, sub: `${d} done so far` },
      ]}
      chart={{ title: 'Activity across the group', total: days.reduce((s, n) => s + n, 0), values: days.length ? days : [0, 0], labels: dayLabels(14) }}
      meeting={next ? { id: next.id, title: next.scope === 'general' ? `${next.title} (general group meeting)` : next.title, starts_at: next.starts_at, minutes: next.duration_min, location: next.location, href: co(next.companies)?.slug ? `/c/${co(next.companies)!.slug}/meetings?m=${next.id}` : '/hq/meetings', company: next.scope === 'general' ? 'ADITH general group' : co(next.companies)?.name } : null}
      meetingsHref="/hq/projects"
      pending={(aps ?? []).map((a) => { const c = co(a.companies); return { id: a.id, title: a.title, dot: c?.accent ?? 'var(--ac)', href: `/c/${c?.slug}/approvals`, canDecide: a.requested_by !== user?.id, approve: approveRequest.bind(null, '/hq', a.id) }; })}
      approvalsHref="/hq/approvals"
      bars={rows.map((r) => ({ name: r.name, value: r.active_projects, color: r.accent, href: `/c/${r.slug}` }))} barsTitle="Projects by company" barsTotal={`${sum(rows, 'active_projects')} active`}
      tasks={taskSegs(todo ?? 0, doing ?? 0, done ?? 0)} feed={feedFrom((log ?? []) as never)}
    />
  );
}
