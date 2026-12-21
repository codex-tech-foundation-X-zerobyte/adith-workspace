// Department tools: the Codex idea adapted to ADITH. Each department carries
// a tool set (departments.tools in the database); a tool key maps to a real
// company route. A placed member/manager sees the union of their departments'
// tools in the sidebar, and the company layout refuses direct URLs outside
// that union. HQ and company admins always see everything; a member with no
// department yet keeps the access they had before departments gated anything.
export type ToolDef = { key: string; label: string; sub: string; path: string; icon: string };

export const TOOLS: ToolDef[] = [
  { key: 'overview', label: 'Overview', sub: 'Company home and pulse', path: '', icon: 'overview' },
  { key: 'department', label: 'My department', sub: 'Your department home, team and tools', path: '/department', icon: 'departments' },
  { key: 'chat', label: 'Chat', sub: 'Channels and direct messages', path: '/chat', icon: 'chat' },
  { key: 'office', label: 'Office', sub: 'Presence, check-in and daily reports', path: '/office', icon: 'people' },
  { key: 'calendar', label: 'Calendar', sub: 'Company calendar', path: '/calendar', icon: 'calendar' },
  { key: 'tasks', label: 'Tasks', sub: 'Work assigned to you and your department', path: '/tasks', icon: 'approvals' },
  { key: 'projects', label: 'Projects', sub: 'Company projects', path: '/projects', icon: 'projects' },
  { key: 'decisions', label: 'Decisions', sub: 'Decisions on record', path: '/decisions', icon: 'documents' },
  { key: 'departments', label: 'Departments', sub: 'Every team in the company', path: '/departments', icon: 'departments' },
  { key: 'people', label: 'People', sub: 'Staff list and access', path: '/people', icon: 'people' },
  { key: 'documents', label: 'Documents', sub: 'Company documents', path: '/documents', icon: 'documents' },
  { key: 'meetings', label: 'Meetings', sub: 'Meetings and calls', path: '/meetings', icon: 'meetings' },
  { key: 'approvals', label: 'Approvals', sub: 'Things waiting on a decision', path: '/approvals', icon: 'approvals' },
  { key: 'clients', label: 'Client portal', sub: 'Clients of this company', path: '/clients', icon: 'people' },
  { key: 'presentations', label: 'Presentation room', sub: 'Present to the team', path: '/presentations', icon: 'live' },
  { key: 'finance', label: 'Finance', sub: 'Budgets, requests and payments', path: '/finance', icon: 'market' },
  { key: 'hr', label: 'Human resources', sub: 'People operations', path: '/hr', icon: 'people' },
  { key: 'requests', label: 'Client requests', sub: 'Requests from clients', path: '/requests', icon: 'requests' },
  { key: 'ai', label: 'AI and MCP', sub: 'Connect an assistant', path: '/account/ai', icon: 'ai' },
];
export const TOOL_BY_KEY = new Map(TOOLS.map((t) => [t.key, t]));
// Always reachable for placed staff, whatever the tool set says.
export const ALWAYS_TOOLS = new Set(['overview', 'department', 'notifications']);

// Which tool a company pathname belongs to (first segment under /c/<slug>;
// specialist tools live under /c/<slug>/tools/<key>).
export function toolForPath(pathname: string, slug: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'c' || parts[1] !== slug) return null;
  if (!parts[2]) return 'overview';
  if (parts[2] === 'tools') return parts[3] ?? null;
  return parts[2];
}
export const toolHref = (base: string, key: string) =>
  key === 'ai' ? '/account/ai'
    : TOOL_BY_KEY.has(key) ? `${base}${TOOL_BY_KEY.get(key)!.path}`
    : `${base}/tools/${key}`;
