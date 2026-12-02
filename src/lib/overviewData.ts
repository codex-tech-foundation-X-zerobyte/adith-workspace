import type { Feed, Seg } from '@/components/ws/OverviewView';
import { ago } from '@/components/ws/OverviewView';

const NAMES: Record<string, string> = {
  'approval.requested': 'Approval requested', 'approval.approved': 'Approval approved', 'approval.rejected': 'Approval rejected', 'approval.cancelled': 'Approval withdrawn',
  'document.uploaded': 'Document uploaded', 'document.deleted': 'Document deleted', 'document.shared_with_clients': 'Document shared with clients', 'meeting.scheduled': 'Meeting scheduled',
  'project.created': 'Project created', 'project.repo_linked': 'Repository linked', 'client_request.created': 'Client request received', 'live.live': 'Live stream started',
  'live.ended': 'Live stream ended', 'post.published': 'Blog post published', 'vendor.applied': 'Seller applied', 'template.submitted': 'Template sent for review',
  'template.approved': 'Template approved', 'task.created_by_ai': 'Task added by an AI assistant', 'task.updated_by_ai': 'Task updated by an AI assistant',
};
export const feedFrom = (rows: { id: number | string; action: string; created_at: string; metadata: unknown }[]): Feed[] =>
  rows.map((r) => {
    const m = (r.metadata ?? {}) as { title?: string; name?: string };
    const label = NAMES[r.action] ?? r.action.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const what = m.title ?? m.name;
    return { id: String(r.id), text: what ? `${label}: ${what}` : label, when: ago(r.created_at), color: /rejected|deleted|ended/.test(r.action) ? 'var(--no)' : /approved|published|live/.test(r.action) ? 'var(--ac)' : 'var(--ca)' };
  });

export const taskSegs = (todo: number, doing: number, done: number): Seg[] => [
  { label: 'Done', n: done, color: 'var(--ac)' }, { label: 'In progress', n: doing, color: 'var(--ca)' }, { label: 'To do', n: todo, color: 'var(--bh)' },
];

// counts per day for the last `days` days, oldest first
export function perDay(iso: string[], days: number) {
  const out = Array.from({ length: days }, () => 0);
  for (const s of iso) { const d = Math.floor((Date.now() - new Date(s).getTime()) / 86400000); if (d >= 0 && d < days) out[days - 1 - d]++; }
  return out;
}
export function dayLabels(days: number) {
  const f = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' });
  return [0, Math.round((days - 1) / 4), Math.round((days - 1) / 2), Math.round(((days - 1) * 3) / 4), days - 1].map((i) => f.format(new Date(Date.now() - (days - 1 - i) * 86400000)));
}
export const firstName = (full: string | null | undefined, email: string | null | undefined) => (full?.trim().split(/\s+/)[0] || email?.split('@')[0] || 'there');
