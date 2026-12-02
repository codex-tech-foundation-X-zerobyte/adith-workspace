import Link from 'next/link';
import { PageHead } from './Bits';
import type { CalEvent } from '@/lib/calendarData';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const shift = (ym: string, by: number) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };

// Month grid and selected-day panel from the design (Workspace, view 7). Days are plain links, so it works without scripts.
export default function CalendarView({ ym, day, events, base, scopeLabel, legend }: { ym: string; day?: string; events: CalEvent[]; base: string; scopeLabel: string; legend: { name: string; accent: string }[] }) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)), lead = first.getUTCDay(), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = new Date().toISOString().slice(0, 10);
  const selected = day && day.startsWith(ym) ? day : today.startsWith(ym) ? today : `${ym}-01`;
  const key = (d: number) => `${ym}-${String(d).padStart(2, '0')}`;
  const by = new Map<string, CalEvent[]>();
  for (const e of events) by.set(e.day, [...(by.get(e.day) ?? []), e]);
  const rows = Math.ceil((lead + days) / 7) * 7;
  const title = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
  const short = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(first);
  const dayEvents = by.get(selected) ?? [];
  const tint = (c: string) => `color-mix(in srgb, ${c} 24%, transparent)`;
  return (
    <>
      <PageHead title="Calendar" sub={`Meetings, deadlines and reviews across ${scopeLabel}.`} />
      <div className="stg cal">
        <div className="gl cd">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h3 style={{ fontSize: 24 }}>{title}</h3>
              <Link href={`${base}?m=${shift(ym, -1)}`} className="ib" aria-label="Previous month">‹</Link>
              <Link href={`${base}?m=${shift(ym, 1)}`} className="ib" aria-label="Next month">›</Link>
            </div>
            <div className="mut" style={{ display: 'flex', gap: 14, fontSize: 13, flexWrap: 'wrap' }}>
              {legend.map((l) => <span key={l.name}><i className="dot" style={{ background: l.accent }} /> {l.name}</span>)}
            </div>
          </div>
          <div className="cgr mono mut" style={{ marginBottom: 8, textAlign: 'center' }}>{DOW.map((d) => <span key={d}>{d}</span>)}</div>
          <div className="cgr">
            {Array.from({ length: rows }, (_, i) => {
              const d = i - lead + 1;
              if (d < 1 || d > days) return <span key={i} className="cell em" aria-hidden="true" />;
              const k = key(d), ev = by.get(k) ?? [];
              return (
                <Link key={i} href={`${base}?m=${ym}&d=${k}`} className={`cell${k === today ? ' nw' : ''}${k === selected ? ' on' : ''}`} aria-current={k === selected ? 'date' : undefined} aria-label={`${d} ${short}, ${ev.length} item${ev.length === 1 ? '' : 's'}`}>
                  <span style={{ fontSize: 14 }}>{d}</span>
                  {ev.slice(0, 2).map((e) => <span key={e.kind + e.id} className="cev" style={{ background: tint(e.accent) }}>{e.title}</span>)}
                  {ev.length > 2 && <span className="cev mut">+{ev.length - 2} more</span>}
                </Link>);
            })}
          </div>
        </div>
        <div className="gl cd">
          <div className="mono mut">Selected day</div>
          <h3 style={{ fontSize: 24, margin: '10px 0 18px' }}>{short} {Number(selected.slice(8))}</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            {dayEvents.map((e) => (
              <Link key={e.kind + e.id} href={e.href} style={{ padding: 14, borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', display: 'block', color: 'inherit', textDecoration: 'none' }}>
                <div className="mut" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}><i className="dot" style={{ background: e.accent }} />{e.company} · {e.kind}</div>
                <div style={{ fontSize: 16, marginTop: 6 }}>{e.title}</div>
              </Link>))}
            {dayEvents.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Nothing scheduled.</div>}
          </div>
        </div>
      </div>
    </>
  );
}
