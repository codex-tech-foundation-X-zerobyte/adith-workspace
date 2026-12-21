import { createClient } from '@/lib/supabase/server';

export type CalEvent = { id: string; day: string; title: string; kind: 'Meeting' | 'Task due' | 'Action due'; company: string; accent: string; href: string };
type Co = { name: string; accent: string; slug: string };
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] : x) ?? null;

export function monthOf(m?: string) {
  if (m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return m;
  return new Date().toISOString().slice(0, 7);
}

// Meetings, open task due dates and open meeting action items that fall in one month.
// Approvals have no due date in the data, so they are not on the calendar.
export async function calendarEvents(ym: string, companyId?: string): Promise<CalEvent[]> {
  const supabase = await createClient();
  const [y, m] = ym.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1)), endEx = new Date(Date.UTC(y, m, 1));
  const d0 = start.toISOString().slice(0, 10), d1 = new Date(endEx.getTime() - 86400000).toISOString().slice(0, 10);
  const sel = 'companies(name, accent, slug)';
  let mq = supabase.from('meetings').select(`id, title, starts_at, company_id, scope, ${sel}`).gte('starts_at', start.toISOString()).lte('starts_at', new Date(endEx.getTime() - 1).toISOString());
  let tq = supabase.from('tasks').select(`id, title, due_date, project_id, status, company_id, ${sel}`).gte('due_date', d0).lte('due_date', d1).neq('status', 'done');
  let aq = supabase.from('meeting_actions').select(`id, title, due_date, meeting_id, done, company_id, ${sel}`).gte('due_date', d0).lte('due_date', d1).eq('done', false);
  if (companyId) { mq = mq.or(`company_id.eq.${companyId},scope.eq.general`); tq = tq.eq('company_id', companyId); aq = aq.eq('company_id', companyId); }
  const [{ data: ms }, { data: ts }, { data: as }] = await Promise.all([mq.limit(500), tq.limit(1000), aq.limit(500)]);
  const co = (r: { companies: unknown }) => one(r.companies as Co | Co[] | null);
  const out: CalEvent[] = [];
  for (const r of ms ?? []) { const c = co(r); const general = (r as { scope?: string }).scope === 'general'; out.push({ id: r.id, day: r.starts_at.slice(0, 10), title: general ? `${r.title} (general group meeting)` : r.title, kind: 'Meeting', company: general ? 'ADITH general group' : c?.name ?? '', accent: c?.accent ?? 'var(--ac)', href: c?.slug ? `/c/${c.slug}/meetings?m=${r.id}` : '/hq/meetings' }); }
  for (const r of ts ?? []) { const c = co(r); out.push({ id: r.id, day: String(r.due_date), title: r.title, kind: 'Task due', company: c?.name ?? '', accent: c?.accent ?? 'var(--ac)', href: r.project_id?`/c/${c?.slug}/projects/${r.project_id}`:`/c/${c?.slug}/tasks` }); }
  for (const r of as ?? []) { const c = co(r); out.push({ id: r.id, day: String(r.due_date), title: r.title, kind: 'Action due', company: c?.name ?? '', accent: c?.accent ?? 'var(--ac)', href: `/c/${c?.slug}/meetings?m=${r.meeting_id}` }); }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
