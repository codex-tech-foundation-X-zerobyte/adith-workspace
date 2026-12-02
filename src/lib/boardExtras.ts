import type { SupabaseClient } from '@supabase/supabase-js';

type T = { project_id: string; status: string; due_date: string | null; assignee_id?: string | null };
const initialsOf = (n: string | null | undefined) => (n ?? '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const fmt = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// Per project: next due date of an open task and up to two assignee initials (the footer of the design's kanban card).
export async function boardExtras(supabase: SupabaseClient, tasks: T[]) {
  const ids = [...new Set(tasks.map((x) => x.assignee_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data } = await supabase.from('profiles').select('id, full_name').in('id', ids);
    (data ?? []).forEach((p: { id: string; full_name: string | null }) => names.set(p.id, p.full_name ?? ''));
  }
  const out = new Map<string, { due: string; people: string[] }>();
  for (const t of tasks) {
    const e = out.get(t.project_id) ?? { due: '', people: [] };
    if (t.status !== 'done' && t.due_date && (!e.due || t.due_date < e.due)) e.due = t.due_date;
    if (t.assignee_id && e.people.length < 2) { const i = initialsOf(names.get(t.assignee_id)); if (!e.people.includes(i)) e.people.push(i); }
    out.set(t.project_id, e);
  }
  return (id: string) => { const e = out.get(id); return { due: e?.due ? 'Due ' + fmt(e.due) : 'No due date', people: e?.people ?? [] }; };
}
