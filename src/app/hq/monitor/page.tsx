import { getAccess } from '@/lib/access';
import { monitorData } from '@/lib/monitorData';
import { groupDash } from '@/lib/dashData';
import MonitorView, { type MonitorSp } from './MonitorView';

export default async function Monitor({ searchParams }: { searchParams: Promise<MonitorSp> }) {
  const [sp, a, { projects, incidents, uptime }, dashAll] = await Promise.all([searchParams, getAccess(), monitorData(null), groupDash()]);
  const ids = new Set(projects.map((p) => p.id));
  const dash = { ...dashAll, rows: dashAll.rows.filter((r) => ids.has(r.project_id)), signals: dashAll.signals.filter((g) => ids.has(g.project_id)) };
  return <MonitorView sp={sp} a={a} projects={projects} incidents={incidents} uptime={uptime} dash={dash} fixedCompany={null} />;
}
