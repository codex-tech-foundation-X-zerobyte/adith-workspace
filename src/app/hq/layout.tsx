import type { Metadata } from 'next';
// Private surface (team office / account): never indexable.
export const metadata: Metadata = { robots: { index: false, follow: false } };
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import WorkspaceShell from '@/components/ws/WorkspaceShell';
import type { NavGroup } from '@/components/ws/SideNav';
import { getAccess } from '@/lib/access';
import { hqShellData } from '@/lib/shellData';

export default async function HqLayout({ children }: { children: React.ReactNode }) {
  const a = await getAccess();
  if (!a) redirect('/login');
  if (!a.isHq) redirect('/workspace'); // only authorised HQ people may see anything under /hq
  const supabase = await createClient();
  const [conv, notif, ai, d] = await Promise.all([
    supabase.rpc('my_conversations'),
    supabase.from('office_notifications').select('*', { count: 'exact', head: true }).eq('recipient_id', a.user.id).is('read_at', null),
    supabase.from('ai_alerts').select('*', { count: 'exact', head: true }).is('read_at', null),
    hqShellData(a.user.id, a.user.email),
  ]);
  const unread = ((conv.data ?? []) as { unread: number }[]).reduce((n, c) => n + c.unread, 0);
  const notifUnread = notif.count ?? 0;
  const aiAlerts = ai.count ?? 0;
  // Group names, order and item labels follow the design's sidebar; only routes that exist are listed.
  const groups: NavGroup[] = [
    { label: 'Companies', items: a.companies.map((c) => ({ href: `/c/${c.slug}`, label: c.name, icon: 'overview', dot: c.accent })) },
    { label: 'Workspace', items: [{ href: '/hq', label: 'Overview', icon: 'overview', exact: true }, { href: '/hq/messages', label: 'Inbox', icon: 'messages' }, { href: '/hq/chat', label: 'Chat', icon: 'chat', badge: unread }, { href: '/hq/meetings', label: 'Meetings', icon: 'meetings' }, { href: '/hq/office', label: 'Office', icon: 'people' }, { href: '/hq/calendar', label: 'Calendar', icon: 'calendar' }] },
    { label: 'Work', items: [
      { href: '/hq/tasks', label: 'Tasks', icon: 'approvals' }, { href: '/hq/projects', label: 'Projects', icon: 'projects' }, { href: '/hq/decisions', label: 'Decisions', icon: 'documents' }, { href: '/hq/departments', label: 'Departments', icon: 'departments' }, { href: '/hq/people', label: 'People', icon: 'people' },
      { href: '/hq/documents', label: 'Documents', icon: 'documents' }, { href: '/hq/approvals', label: 'Approvals', icon: 'approvals', badge: d.pending }] },
    { label: 'Publishing', items: [{ href: '/hq/live', label: 'Live studio', icon: 'live' }, { href: '/hq/blog', label: 'Blog', icon: 'blog' }] },
    { label: 'Website', items: [{ href: '/hq/site/team', label: 'Team', icon: 'people' }, { href: '/hq/site/services', label: 'Services', icon: 'engineering' }, { href: '/hq/site/work', label: 'Work', icon: 'projects' }, { href: '/hq/site/companies', label: 'Companies', icon: 'overview' }] },
    { label: 'Services', open: false, items: [
      { href: '/hq/engineering', label: 'Developer centre', icon: 'engineering' }, { href: '/hq/github', label: 'GitHub organisation', icon: 'engineering' }, { href: '/hq/clients', label: 'Client portal', icon: 'people' }, { href: '/hq/presentations', label: 'Presentation room', icon: 'live' }, { href: '/hq/monitor', label: 'Super monitor', icon: 'audit' }, { href: '/hq/finance', label: 'Finance', icon: 'market' }, { href: '/hq/operations', label: 'Operations', icon: 'approvals' }, { href: '/hq/hr', label: 'Human resources', icon: 'people' }, { href: '/hq/marketplace', label: 'Marketplace', icon: 'market', badge: d.market }, { href: '/account/ai', label: 'AI and MCP', icon: 'ai' }] },
    { label: 'Insights', open: false, items: [{ href: '/hq/reports', label: 'Reports', icon: 'overview' }, { href: '/hq/audit', label: 'Audit log', icon: 'audit' }, { href: '/hq/security', label: 'Security', icon: 'audit' }, { href: '/hq/ai-operations', label: 'AI operations', icon: 'ai', badge: aiAlerts }] },
    { label: 'Admin', open: false, items: [{ href: '/hq/access', label: 'Users and access', icon: 'people' }, { href: '/hq/integrations', label: 'Integrations', icon: 'market' }, { href: '/hq/settings', label: 'Settings', icon: 'overview' }] },
  ];
  return (
    <WorkspaceShell scope="Group" base="/hq" groups={groups} user={d.who} progress={{ label: 'Task completion', pct: d.pct, sub: `${d.done} done, ${d.open} open across the group` }}
      newHref="/hq/projects" newLabel="New project" bellHref="/hq/notifications" bellCount={notifUnread}>{children}</WorkspaceShell>
  );
}
