import type { ReactNode } from 'react';
import { RichText } from '@/components/Markdown';

// Page header used by every workspace view in the design: big title, one line of help, optional action on the right.
export function PageHead({ title, sub, right }: { title: string; sub: string; right?: ReactNode }) {
  return <div className="hd0"><div><h1>{title}</h1><p className="mut">{sub}</p></div>{right}</div>;
}

// Row of stat cards from the design (label, big number, optional note).
export function StatRow({ stats }: { stats: { label: string; value: string | number; note?: string; color?: string }[] }) {
  return (
    <div className="g4 stg">
      {stats.map((x) => (
        <div key={x.label} className="gl cd"><div className="mut" style={{ fontSize: 13 }}>{x.label}</div>
          <div style={{ fontSize: 34, letterSpacing: '-.04em', marginTop: 10, color: x.color }}>{x.value}</div>
          {x.note && <div className="mut" style={{ fontSize: 12, marginTop: 6 }}><RichText text={x.note} /></div>}</div>))}
    </div>
  );
}

export const initials = (n: string | null | undefined) => (n ?? '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// Ring from the design (donut with a centre label).
export function Ring({ pct, size = 124, label, stroke = 6, margin = '14px auto', weight = 500 }: { pct: number; size?: number; label?: string; stroke?: number; margin?: string; weight?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" role="img" aria-label={`${pct}%`} style={{ margin, display: 'block' }}>
      <circle cx="28" cy="28" r="22" fill="none" style={{ stroke: 'var(--tx)' }} strokeWidth={stroke} />
      <circle className="rgc" cx="28" cy="28" r="22" fill="none" strokeWidth={stroke} strokeLinecap="round" pathLength="100" strokeDasharray={`${pct} 100`} transform="rotate(-90 28 28)" style={{ stroke: 'var(--ac)' }} />
      <text x="28" y="31" textAnchor="middle" style={{ fill: 'var(--ink)', fontSize: 10, fontWeight: weight }}>{label ?? `${pct}%`}</text>
    </svg>
  );
}
