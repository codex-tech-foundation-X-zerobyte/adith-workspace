export const statusLabel: Record<string, string> = { planning: 'Planning', active: 'Active', on_hold: 'On hold', done: 'Done' };

export function StatusTag({ status }: { status: string }) {
  const c = status === 'active' ? 'var(--ac)' : status === 'on_hold' ? '#F5B84B' : 'var(--mut)';
  return <span className="tag" style={{ color: c, borderColor: c }}>{statusLabel[status] ?? status}</span>;
}

export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 140 }}>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress" style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--bd)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--ac)' }} />
      </div>
      <span className="mut" style={{ fontSize: 12, width: 34 }}>{pct}%</span>
    </div>
  );
}

// done/total task counts per project from a flat list of tasks
export function tally(tasks: { project_id: string; status: string }[]) {
  const m = new Map<string, { done: number; total: number }>();
  for (const t of tasks) { const x = m.get(t.project_id) ?? { done: 0, total: 0 }; x.total++; if (t.status === 'done') x.done++; m.set(t.project_id, x); }
  return m;
}
