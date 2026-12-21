import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import OverviewView from '@/components/ws/OverviewView';
import { approveRequest } from '../../overview-actions';
import { dayLabels, feedFrom, firstName, perDay, taskSegs } from '@/lib/overviewData';

export default async function CompanyHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [{ data: prof }, { count: people }, { data: projects }, { data: tasks }, { data: mt }, { data: aps }, { data: canApprove }, { data: log }, { data: depts }] = await Promise.all([
    supabase.from('profiles').select('full_name').eq('id', user!.id).maybeSingle(),
    supabase.from('memberships').select('*', { count: 'exact', head: true }).eq('company_id', company.id),
    supabase.from('projects').select('status').eq('company_id', company.id).is('deleted_at', null),
    supabase.from('tasks').select('status, due_date, created_at').eq('company_id', company.id).limit(5000),
    supabase.from('meetings').select('id, title, starts_at, duration_min, location').eq('company_id', company.id).gte('starts_at', new Date(Date.now() - 3600000).toISOString()).order('starts_at').limit(5),
    supabase.from('approvals').select('id, title, requested_by').eq('company_id', company.id).eq('status', 'pending').order('created_at').limit(3),
    supabase.rpc('can_approve', { cid: company.id }),
    supabase.from('audit_log').select('id, action, created_at, metadata').eq('company_id', company.id).order('created_at', { ascending: false }).limit(6),
    supabase.from('departments').select('id, name').eq('company_id', company.id).order('name'),
  ]);
  const ts = tasks ?? [], by = (s: string) => ts.filter((t) => t.status === s).length;
  const open = ts.filter((t) => t.status !== 'done'), overdue = open.filter((t) => t.due_date && t.due_date < new Date().toISOString().slice(0, 10)).length;
  const pct = ts.length ? Math.round((by('done') / ts.length) * 100) : 0;
  const pj = projects ?? [], st = (s: string) => pj.filter((p) => p.status === s).length;
  const next = (mt ?? []).find((x) => new Date(x.starts_at).getTime() + x.duration_min * 60000 >= Date.now());
  const days = perDay(ts.map((t) => t.created_at).filter((c) => c >= since), 14);
  return (
    <>
      <OverviewView
        first={firstName(prof?.full_name, user?.email)} scopeText={company.name}
        stats={[
          { label: 'People', value: String(people ?? 0), sub: `${depts?.length ?? 0} departments` },
          { label: 'Active projects', value: String(st('active')), sub: `${pj.length} projects in total` },
          { label: 'Open tasks', value: String(open.length), sub: `${overdue} overdue` },
          { label: 'Task completion', value: `${pct}%`, ring: pct, sub: `${by('done')} of ${ts.length} done` },
        ]}
        chart={{ title: 'Tasks created', total: days.reduce((s, n) => s + n, 0), values: days, labels: dayLabels(14) }}
        meeting={next ? { id: next.id, title: next.title, starts_at: next.starts_at, minutes: next.duration_min, location: next.location, href: `/c/${slug}/meetings/${next.id}` } : null}
        meetingsHref={`/c/${slug}/meetings`}
        pending={(aps ?? []).map((a) => ({ id: a.id, title: a.title, dot: company.accent, href: `/c/${slug}/approvals`, canDecide: !!canApprove && a.requested_by !== user?.id, approve: approveRequest.bind(null, `/c/${slug}`, a.id) }))}
        approvalsHref={`/c/${slug}/approvals`}
        bars={[['Active', 'active', 'var(--ac)'], ['Planning', 'planning', 'var(--ca)'], ['On hold', 'on_hold', 'var(--warn)'], ['Done', 'done', 'var(--bh)']].map(([n, k, c]) => ({ name: n, value: st(k), color: c }))}
        barsTitle="Projects by status" barsTotal={`${pj.length} total`}
        tasks={taskSegs(by('todo'), by('doing'), by('done'))} feed={feedFrom((log ?? []) as never)}
      />
      {(depts ?? []).length > 0 && (
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Departments</h3>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>{(depts ?? []).map((d) => <span key={d.id} className="chip" style={{ color: 'var(--mut)', fontSize: 12, padding: '6px 14px' }}>{d.name}</span>)}</div></div>)}
    </>
  );
}
