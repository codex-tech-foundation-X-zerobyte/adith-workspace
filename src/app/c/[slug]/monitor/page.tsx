import { notFound } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { monitorData } from '@/lib/monitorData';
import { groupDash } from '@/lib/dashData';
import MonitorView, { type MonitorSp } from '@/app/hq/monitor/MonitorView';

// Each private company has its own Super Monitor showing only its own
// projects (Samuel, 21 Dec 2026). HQ monitor shows HQ/general projects.
// Access follows the company: members see their company's monitor,
// co-founders read it when they enter the company (Batch B read-only
// guard still refuses their writes in the database).
export default async function CompanyMonitor({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<MonitorSp>;
}) {
  const { slug } = await params;
  const a = await getAccess();
  const company = a?.companies.find((c) => c.slug === slug);
  if (!a || !company) notFound();
  const [sp, { projects, incidents, uptime }, dashAll] = await Promise.all([
    searchParams, monitorData(company.id), groupDash(),
  ]);
  const ids = new Set(projects.map((p) => p.id));
  const dash = {
    ...dashAll,
    rows: dashAll.rows.filter((r) => ids.has(r.project_id)),
    signals: dashAll.signals.filter((g) => ids.has(g.project_id)),
  };
  return (
    <MonitorView sp={sp} a={a} projects={projects} incidents={incidents} uptime={uptime} dash={dash}
      base={`/c/${slug}/monitor`} title="Super monitor"
      sub={`Health, incidents and revenue for ${company.name} projects only.`}
      fixedCompany={company.id} />
  );
}
