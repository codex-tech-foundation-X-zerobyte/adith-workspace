// Small server-rendered SVG charts. No libraries; colours come from the theme so they work in light and dark.

export function BarChart({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  const w = 640, h = 160, pad = 24, max = Math.max(1, ...data.map((d) => d.value));
  const bw = (w - pad * 2) / Math.max(1, data.length);
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}. ${total} in total over ${data.length} days.`} style={{ width: '100%', height: 'auto' }}>
        <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} stroke="var(--bd2)" />
        {data.map((d, i) => {
          const bh = Math.round(((h - pad * 2) * d.value) / max);
          return (
            <g key={i}>
              <rect className="barg" style={{ animationDelay: `${i * 0.04}s` }} x={pad + i * bw + 3} y={h - pad - bh} width={Math.max(2, bw - 6)} height={bh} rx={3} fill="var(--ac)" opacity={d.value ? 1 : 0.25}>
                <title>{`${d.label}: ${d.value}`}</title>
              </rect>
              {(i === 0 || i === data.length - 1 || i === Math.floor(data.length / 2)) && (
                <text x={pad + i * bw + bw / 2} y={h - 6} textAnchor="middle" fontSize="11" fill="var(--mut)">{d.label}</text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

// One stacked horizontal bar per company: done, open and overdue tasks.
export function TaskBars({ rows }: { rows: { name: string; accent: string; done: number; open: number; overdue: number }[] }) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {rows.map((r) => {
        const open = Math.max(0, r.open - r.overdue), total = r.done + r.open;
        const pct = (n: number) => (total ? `${(n / total) * 100}%` : '0%');
        return (
          <div key={r.name}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 6 }}>
              <span style={{ borderLeft: `3px solid ${r.accent}`, paddingLeft: 8 }}>{r.name}</span>
              <span className="mut">{r.done} done · {r.open} open{r.overdue ? ` · ${r.overdue} overdue` : ''}</span>
            </div>
            <div role="img" aria-label={`${r.name}: ${r.done} done, ${open} open, ${r.overdue} overdue`} style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', background: 'var(--bd)' }}>
              <div className="segg" style={{ width: pct(r.done), background: 'var(--ac)' }} />
              <div className="segg" style={{ width: pct(open), background: 'var(--bd2)', animationDelay: '.1s' }} />
              <div className="segg" style={{ width: pct(r.overdue), background: 'var(--no)', animationDelay: '.2s' }} />
            </div>
          </div>
        );
      })}
      <div className="mut" style={{ display: 'flex', gap: 18, fontSize: 12 }}>
        <span><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--ac)', marginRight: 6 }} />Done</span>
        <span><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--bd2)', marginRight: 6 }} />Open</span>
        <span><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--no)', marginRight: 6 }} />Overdue</span>
      </div>
    </div>
  );
}
