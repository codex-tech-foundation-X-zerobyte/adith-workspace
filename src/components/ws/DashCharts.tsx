import { lagosTime, type Bucket } from '@/lib/dashMath';

const W = 640, H = 200, L = 62, R = 8, T = 10, Bt = 30;

// Response time over time, drawn as a pulse line. Spikes get a ring; buckets where checks failed get a red tick on the floor. Pure SVG, no client script.
export function PulseChart({ data, spikeAt, label }: { data: Bucket[]; spikeAt: Set<string>; label: string }) {
  const vals = data.map((d) => d.avg_ms).filter((v): v is number => v != null);
  if (data.length < 2 || vals.length === 0) return <div className="mut" style={{ fontSize: 14, padding: '40px 0', textAlign: 'center' }}>Not enough checks yet to draw the pulse.</div>;
  const max = Math.max(100, ...data.map((d) => d.p95_ms ?? 0), ...vals) * 1.1, x = (i: number) => L + (i / (data.length - 1)) * (W - L - R), y = (v: number) => T + (1 - v / max) * (H - T - Bt);
  const segs: string[] = []; let cur: string[] = [];
  data.forEach((d, i) => { if (d.avg_ms == null) { if (cur.length) segs.push(cur.join(' ')); cur = []; } else cur.push(`${x(i).toFixed(1)},${y(d.avg_ms).toFixed(1)}`); });
  if (cur.length) segs.push(cur.join(' '));
  const area = segs.filter((s) => s.split(' ').length > 1).map((s) => { const pts = s.split(' '); return `${pts[0].split(',')[0]},${H - Bt} ${s} ${pts[pts.length - 1].split(',')[0]},${H - Bt}`; });
  const ticks = [0, 0.5, 1].map((f) => Math.round((max / 1.1) * f));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} style={{ display: 'block', overflow: 'visible' }}>
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--gb)" strokeWidth="1" /><text x={L - 6} y={y(t) + 4} textAnchor="end" style={{ fill: 'var(--mut)', fontSize: 15 }}>{t} ms</text></g>)}
      {area.map((a, i) => <polygon key={i} points={a} style={{ fill: 'var(--ac)', opacity: 0.1 }} />)}
      {segs.map((s, i) => <polyline key={i} points={s} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--ac)' }} />)}
      {data.map((d, i) => d.avg_ms != null && spikeAt.has(d.bucket) ? <circle key={d.bucket} cx={x(i)} cy={y(d.avg_ms)} r="5" fill="none" strokeWidth="2" style={{ stroke: '#F5B544' }}><title>{`Spike: ${d.avg_ms} ms at ${lagosTime(d.bucket)}`}</title></circle> : null)}
      {data.map((d, i) => d.failed_n > 0 ? <rect key={'f' + d.bucket} x={x(i) - 2} y={H - Bt - 6} width="4" height="6" rx="1" style={{ fill: 'var(--no)' }}><title>{`${d.failed_n} failed check${d.failed_n === 1 ? '' : 's'} at ${lagosTime(d.bucket)}`}</title></rect> : null)}
      <text x={L} y={H - 8} style={{ fill: 'var(--mut)', fontSize: 15 }}>{lagosTime(data[0].bucket)}</text>
      <text x={W - R} y={H - 8} textAnchor="end" style={{ fill: 'var(--mut)', fontSize: 15 }}>{lagosTime(data[data.length - 1].bucket)}</text>
    </svg>
  );
}

// Bars for a daily series (revenue, visits). `fmt` writes the hover text.
export function Bars({ items, fmt, label, color = 'var(--ac)' }: { items: { key: string; value: number }[]; fmt: (v: number, key: string) => string; label: string; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div role="img" aria-label={label} className="bars" style={{ '--n': items.length, alignItems: 'end', height: 92 } as React.CSSProperties}>
      {items.map((i) => <i key={i.key} title={fmt(i.value, i.key)} style={{ display: 'block', height: `${Math.max(i.value > 0 ? 4 : 1, (i.value / max) * 100)}%`, borderRadius: 3, background: i.value > 0 ? color : 'var(--gb)' }} />)}
    </div>
  );
}

// One small square per day: green all good, amber some failures, red mostly down, grey nothing checked.
export function DayBars({ days, label }: { days: { day: string; ok_n: number; failed_n: number }[]; label: string }) {
  return (
    <div role="img" aria-label={label} className="bars" style={{ '--n': days.length } as React.CSSProperties}>
      {days.map((d) => { const n = d.ok_n + d.failed_n, up = n ? d.ok_n / n : null; return <i key={d.day} title={`${d.day}: ${up == null ? 'not checked' : (up * 100).toFixed(up === 1 ? 0 : 1) + '% up'}`} style={{ aspectRatio: '1/1.8', borderRadius: 3, background: up == null ? 'var(--gb)' : up >= 0.999 ? 'var(--cb)' : up >= 0.9 ? '#F5B544' : 'var(--no)' }} />; })}
    </div>
  );
}
