import { getAccess } from '@/lib/access';
import { monitorData } from '@/lib/monitorData';
import { groupDash } from '@/lib/dashData';
import MonitorView, { type MonitorSp } from './MonitorView';
import { telegramChannel } from '@/lib/telegramAlerts';

// HQ Super monitor shows every monitored project across all companies
// (Samuel, 21 Dec 2026: projects were not loading here because this page
// only asked for HQ/general projects, and all five live projects belong
// to Sephry). Each company monitor still shows only its own projects.
export default async function Monitor({ searchParams }: { searchParams: Promise<MonitorSp> }) {
  const [sp, a, { projects, incidents, uptime }, dash, telegram] = await Promise.all([searchParams, getAccess(), monitorData(), groupDash(), telegramChannel()]);
  return <MonitorView sp={sp} a={a} projects={projects} incidents={incidents} uptime={uptime} dash={dash} telegram={telegram} />;
}
