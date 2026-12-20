import { getAccess } from '@/lib/access';
import { monitorData } from '@/lib/monitorData';
import { groupDash } from '@/lib/dashData';
import MonitorView, { type MonitorSp } from './MonitorView';

export default async function Monitor({ searchParams }: { searchParams: Promise<MonitorSp> }) {
  const [sp, a, { projects, incidents, uptime }, dash] = await Promise.all([searchParams, getAccess(), monitorData(), groupDash()]);
  return <MonitorView sp={sp} a={a} projects={projects} incidents={incidents} uptime={uptime} dash={dash} />;
}
