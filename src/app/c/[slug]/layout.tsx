import { notFound, redirect } from 'next/navigation';
import WorkspaceShell from '@/components/ws/WorkspaceShell';
import type { NavGroup } from '@/components/ws/SideNav';
import { getAccess } from '@/lib/access';
import { companyShellData } from '@/lib/shellData';
import { createClient } from '@/lib/supabase/server';

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await getAccess();
  if (!a) redirect('/login');
  // The database only returns this company if the person is allowed to see it.
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, slug, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: staffOk } = await supabase.rpc('is_staff', { cid: company.id });
  if (!staffOk) redirect(`/portal/${slug}`); // clients and vendors never see the staff workspace
  const unread = (((await (await createClient()).rpc('my_conversations')).data ?? []) as { unread: number }[]).reduce((n, c) => n + c.unread, 0);
  const notifUnread = (await supabase.from('office_notifications').select('*', { count: 'exact', head: true }).eq('recipient_id', a.user.id).is('read_at', null)).count ?? 0;
  const d = await companyShellData(a.user.id, a.user.email, company);
  const base = `/c/${slug}`;
  // Group names, order and item labels follow the design's sidebar; only routes that exist are listed.
  const groups: NavGroup[] = [
    { label: 'Workspace', items: [{ href: base, label: 'Overview', icon: 'overview', exact: true }, { href: `${base}/chat`, label: 'Chat', icon: 'chat', badge: unread }, { href: `${base}/office`, label: 'Office', icon: 'people' }, { href: `${base}/calendar`, label: 'Calendar', icon: 'calendar' }] },
    { label: 'Work', items: [
      { href: `${base}/tasks`, label: 'Tasks', icon: 'approvals' }, { href: `${base}/projects`, label: 'Projects', icon: 'projects' }, { href: `${base}/decisions`, label: 'Decisions', icon: 'documents' }, { href: `${base}/departments`, label: 'Departments', icon: 'departments' }, { href: `${base}/people`, label: 'People', icon: 'people' },
      { href: `${base}/documents`, label: 'Documents', icon: 'documents' }, { href: `${base}/meetings`, label: 'Meetings', icon: 'meetings' },
      { href: `${base}/approvals`, label: 'Approvals', icon: 'approvals', badge: d.pending }] },
    { label: 'Services', open: false, items: [
      { href: `${base}/clients`, label: 'Client portal', icon: 'people' }, { href: `${base}/presentations`, label: 'Presentation room', icon: 'live' }, { href: `${base}/finance`, label: 'Finance', icon: 'market' }, { href: `${base}/hr`, label: 'Human resources', icon: 'people' }, { href: `${base}/requests`, label: 'Client requests', icon: 'requests', badge: d.requests }, { href: '/account/ai', label: 'AI and MCP', icon: 'ai' }] },
    ...(a.isHq ? [{ label: 'Admin', open: false, items: [{ href: '/hq', label: 'Back to HQ', icon: 'back' }] }] : []),
  ];
  return (
    <WorkspaceShell scope={company.name} base={base} groups={groups} user={d.who} progress={{ label: 'Task completion', pct: d.pct, sub: `${d.done} of ${d.total} tasks done` }}
      newHref={`${base}/projects`} newLabel="New project" bellHref={`${base}/notifications`} bellDot={notifUnread > 0} accent={company.accent}>{children}</WorkspaceShell>
  );
}
