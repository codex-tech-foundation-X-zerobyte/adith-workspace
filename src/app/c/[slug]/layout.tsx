import { notFound, redirect } from 'next/navigation';
import WorkspaceShell from '@/components/ws/WorkspaceShell';
import type { NavGroup } from '@/components/ws/SideNav';
import { getAccess } from '@/lib/access';
import { companyShellData } from '@/lib/shellData';
import { createClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { myPlacement } from '@/lib/myDepartments';
import { toolForPath, TOOL_BY_KEY, toolHref } from '@/lib/departmentTools';
import { SPECIALIST_BY_KEY } from '@/lib/departmentToolCatalog';

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await getAccess();
  if (!a) redirect('/login');
  // The database only returns this company if the person is allowed to see it.
  const company = a.companies.find((c) => c.slug === slug);
  if (!company) notFound();
  const supabase = await createClient();
  const [staff, conv, notif, d] = await Promise.all([
    supabase.rpc('is_staff', { cid: company.id }),
    supabase.rpc('my_conversations'),
    supabase.from('office_notifications').select('*', { count: 'exact', head: true }).eq('recipient_id', a.user.id).is('read_at', null),
    companyShellData(a.user.id, a.user.email, company),
  ]);
  if (!staff.data) redirect(`/portal/${slug}`); // clients and vendors never see the staff workspace
  const unread = ((conv.data ?? []) as { unread: number }[]).reduce((n, c) => n + c.unread, 0);
  const notifUnread = notif.count ?? 0;
  const base = `/c/${slug}`;
  // Department-customized workspace: a placed member/manager gets the union
  // of their departments' tools. HQ/company_admin and unplaced staff are
  // never gated. Direct URLs outside the union are refused here, not just
  // hidden from the sidebar.
  const placement = await myPlacement(company.id, a.user.id, a.isHq);
  if (placement.gated) {
    const tool = toolForPath((await headers()).get('x-pathname') ?? '', slug);
    if (tool && (TOOL_BY_KEY.has(tool) || SPECIALIST_BY_KEY.has(tool)) && !placement.tools.has(tool))
      redirect(`${base}/department?denied=${tool}`);
  }
  // Group names, order and item labels follow the design's sidebar; only routes that exist are listed.
  const groups: NavGroup[] = [
    { label: 'Workspace', items: [{ href: base, label: 'Overview', icon: 'overview', exact: true }, ...(placement.departments.length ? [{ href: `${base}/department`, label: 'My department', icon: 'departments' }] : []), { href: `${base}/chat`, label: 'Chat', icon: 'chat', badge: unread }, { href: `${base}/office`, label: 'Office', icon: 'people' }, { href: `${base}/calendar`, label: 'Calendar', icon: 'calendar' }] },
    { label: 'Work', items: [
      { href: `${base}/tasks`, label: 'Tasks', icon: 'approvals' }, { href: `${base}/projects`, label: 'Projects', icon: 'projects' }, { href: `${base}/decisions`, label: 'Decisions', icon: 'documents' }, { href: `${base}/departments`, label: 'Departments', icon: 'departments' }, { href: `${base}/people`, label: 'People', icon: 'people' },
      { href: `${base}/documents`, label: 'Documents', icon: 'documents' }, { href: `${base}/meetings`, label: 'Meetings', icon: 'meetings' },
      { href: `${base}/approvals`, label: 'Approvals', icon: 'approvals', badge: d.pending }] },
    { label: 'Services', open: false, items: [
      { href: `${base}/monitor`, label: 'Super monitor', icon: 'audit' }, { href: `${base}/clients`, label: 'Client portal', icon: 'people' }, { href: `${base}/presentations`, label: 'Presentation room', icon: 'live' }, { href: `${base}/finance`, label: 'Finance', icon: 'market' }, { href: `${base}/operations`, label: 'Operations', icon: 'approvals' }, { href: `${base}/hr`, label: 'Human resources', icon: 'people' }, { href: `${base}/requests`, label: 'Client requests', icon: 'requests', badge: d.requests }, { href: '/account/ai', label: 'AI and MCP', icon: 'ai' }] },
    ...(a.isHq ? [{ label: 'Admin', open: false, items: [{ href: '/hq', label: 'Back to HQ', icon: 'back' }] }] : []),
  ];
  // Specialist department tools the member's departments carry, as their own
  // sidebar group (developer/marketing/security tools, not module links).
  const specialist = [...placement.tools]
    .map((k) => SPECIALIST_BY_KEY.get(k)).filter((t): t is NonNullable<typeof t> => !!t)
    .sort((x, y) => x.group.localeCompare(y.group) || x.label.localeCompare(y.label));
  if (specialist.length) groups.splice(1, 0, {
    label: 'Department tools', open: false,
    items: specialist.map((t) => ({ href: toolHref(base, t.key), label: t.label, icon: 'engineering' })),
  });
  const navGroups = placement.gated
    ? groups.map((g) => ({ ...g, items: g.items.filter((i) => {
        const key = i.href === '/account/ai' ? 'ai' : toolForPath(i.href, slug);
        return !key || placement.tools.has(key);
      }) })).filter((g) => g.items.length > 0)
    : groups;
  const readOnly = a.readOnlyIds.has(company.id);
  return (
    <WorkspaceShell scope={company.name} base={base} groups={navGroups} user={d.who} progress={{ label: 'Task completion', pct: d.pct, sub: `${d.done} of ${d.total} tasks done` }}
      newHref={readOnly ? undefined : `${base}/projects`} newLabel="New project" bellHref={`${base}/notifications`} bellCount={notifUnread} accent={company.accent}>
      {readOnly && (
        <div role="status" style={{ border: '1px solid var(--bd)', borderRadius: 12, padding: '12px 16px', marginBottom: 16, display: 'grid', gap: 4 }}>
          <b>Read-only view</b>
          <span className="mut" style={{ fontSize: 14 }}>You are viewing {company.name} as a co-founder. You can see everything here, but you cannot change anything unless the {company.name} owner grants you read and write access, or invites you in as staff.</span>
        </div>
      )}
      {children}
    </WorkspaceShell>
  );
}
