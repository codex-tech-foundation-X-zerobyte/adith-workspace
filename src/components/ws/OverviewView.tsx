import Link from 'next/link';
import Greeting from '@/components/Greeting';
import LocalTime from '@/components/LocalTime';

export type Stat = { label: string; value: string; sub?: string; ring?: number };
export type Seg = { label: string; n: number; color: string };
export type Meeting = { id: string; title: string; starts_at: string; minutes: number; location: string | null; href: string; company?: string };
export type Pending = { id: string; title: string; dot: string; href: string; canDecide: boolean; approve?: () => Promise<void> };
export type BarRow = { name: string; value: number; color: string; href?: string };
export type Feed = { id: string; text: string; when: string; color?: string };

const when = (iso: string) => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
export const ago = when;
const until = (iso: string) => { const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000); return m <= 0 ? 'Now' : m < 60 ? `In ${m} min` : m < 1440 ? `In ${Math.round(m / 60)} h` : `In ${Math.round(m / 1440)} d`; };

// The bento overview from the design, filled with real numbers by the page that uses it.
export default function OverviewView({ first, scopeText, stats, chart, meeting, meetingsHref, pending, approvalsHref, bars, barsTitle, barsTotal, tasks, feed }: {
  first: string; scopeText: string; stats: Stat[]; chart: { title: string; total: number; values: number[]; labels: string[] };
  meeting: Meeting | null; meetingsHref: string; pending: Pending[]; approvalsHref: string; bars: BarRow[]; barsTitle: string; barsTotal: string; tasks: Seg[]; feed: Feed[];
}) {
  const max = Math.max(1, ...chart.values), n = Math.max(2, chart.values.length);
  const pts = chart.values.map((v, i) => [(i / (n - 1)) * 640, 200 - (v / max) * 170] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L640 220 L0 220 Z`;
  const tt = tasks.reduce((s, t) => s + t.n, 0);
  let acc = 0;
  const bmax = Math.max(1, ...bars.map((b) => b.value));
  return (
    <>
      <div style={{ padding: '8px 8px 0' }}>
        <h1 style={{ fontSize: 40, lineHeight: 1.1 }}><Greeting />, {first}</h1>
        <p className="mut" style={{ margin: '8px 0 0', fontSize: 16 }}>Here is what is happening across {scopeText} today.</p>
      </div>
      <div className="g4 stg">
        {stats.map((x) => (
          <div key={x.label} className="gl cd">
            <div className="mut" style={{ fontSize: 13 }}>{x.label}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 12 }}>
              <div style={{ fontSize: 38, letterSpacing: '-.04em', lineHeight: 1 }}>{x.value}</div>
              {x.ring !== undefined && (
                <svg width="52" height="52" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="22" fill="none" style={{ stroke: 'var(--tx)' }} strokeWidth="6" /><circle className="rgc" cx="28" cy="28" r="22" fill="none" strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray={`${x.ring} 100`} transform="rotate(-90 28 28)" style={{ stroke: 'var(--ac)' }} /></svg>)}
            </div>
            {x.sub && <div className="mut" style={{ marginTop: 14, fontSize: 13 }}>{x.sub}</div>}
          </div>))}
      </div>
      <div className="g2 stg">
        <div className="gl cd">
          <div className="mut" style={{ fontSize: 13 }}>{chart.title}</div>
          <div style={{ display: 'flex', gap: 14, alignItems: 'baseline', marginTop: 8 }}><span style={{ fontSize: 44, letterSpacing: '-.04em', lineHeight: 1 }}>{chart.total}</span><span className="mut" style={{ fontSize: 14 }}>last {chart.values.length} days</span></div>
          <svg viewBox="0 0 640 220" preserveAspectRatio="none" style={{ width: '100%', height: 230, marginTop: 18, display: 'block' }} role="img" aria-label={`${chart.title}: ${chart.total} in ${chart.values.length} days`}>
            {[55, 110, 165].map((y) => <line key={y} x1="0" y1={y} x2="640" y2={y} style={{ stroke: 'var(--tx)' }} strokeWidth="1" />)}
            <path d={area} style={{ fill: 'var(--ac)', opacity: 0.12, animation: 'ar0 1.4s .4s both' }} />
            <path className="ln" pathLength={1} d={line} fill="none" strokeWidth="2.6" strokeLinecap="round" style={{ stroke: 'var(--ac)' }} vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="mut" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>{chart.labels.map((l, i) => <span key={i} style={{ fontSize: 12 }}>{l}</span>)}</div>
        </div>
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="gl cd">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="mono mut">Next meeting</span>{meeting && <span className="chip" style={{ color: 'var(--ac)' }}>{until(meeting.starts_at)}</span>}</div>
            {meeting ? (<>
              <h3 style={{ fontSize: 24, marginTop: 16 }}>{meeting.title}</h3>
              <div className="mut" style={{ fontSize: 14, marginTop: 6 }}><LocalTime iso={meeting.starts_at} /> &middot; {meeting.minutes} min{meeting.location ? ` · ${meeting.location}` : ''}{meeting.company ? ` · ${meeting.company}` : ''}</div>
              <div style={{ display: 'flex', alignItems: 'center', marginTop: 18 }}><div style={{ flex: 1 }} /><Link href={meeting.href} className="pb pri" style={{ height: 38 }}>Open</Link></div>
            </>) : (<>
              <h3 style={{ fontSize: 22, marginTop: 16 }}>Nothing scheduled</h3>
              <div className="mut" style={{ fontSize: 14, marginTop: 6 }}>Plan the next meeting and it will show here.</div>
              <div style={{ display: 'flex', marginTop: 18 }}><div style={{ flex: 1 }} /><Link href={meetingsHref} className="pb" style={{ height: 38 }}>Schedule</Link></div>
            </>)}
          </div>
          <div className="gl cd">
            <div className="mono mut" style={{ marginBottom: 12 }}>Awaiting your approval</div>
            {pending.length === 0 && <div className="mut" style={{ fontSize: 14, borderTop: '1px solid var(--gb)', paddingTop: 12 }}>Nothing is waiting.</div>}
            {pending.map((a) => (
              <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--gb)' }}>
                <i className="dot" style={{ background: a.dot }} /><span style={{ flex: 1, fontSize: 14, overflowWrap: 'anywhere' }}>{a.title}</span>
                {a.canDecide && a.approve ? <form action={a.approve}><button className="pb" style={{ height: 30, padding: '0 12px', fontSize: 12 }}>Approve</button></form>
                  : <Link href={a.href} className="pb" style={{ height: 30, padding: '0 12px', fontSize: 12 }}>Open</Link>}
              </div>))}
            {pending.length > 0 && <Link href={approvalsHref} className="mut" style={{ fontSize: 13, display: 'inline-block', marginTop: 8 }}>All approvals &rarr;</Link>}
          </div>
        </div>
      </div>
      <div className="g3 stg">
        <div className="gl cd">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><h3 style={{ fontSize: 19 }}>{barsTitle}</h3><span className="mut" style={{ fontSize: 13 }}>{barsTotal}</span></div>
          <div style={{ display: 'grid', gap: 20, marginTop: 24 }}>
            {bars.length === 0 && <span className="mut" style={{ fontSize: 14 }}>Nothing yet.</span>}
            {bars.map((b, i) => (
              <div key={b.name}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}>{b.href ? <Link href={b.href}>{b.name}</Link> : <span>{b.name}</span>}<span className="mut">{b.value}</span></div>
                <div className="trk"><div className="bar" style={{ width: `${(b.value / bmax) * 100}%`, background: b.color, animationDelay: `${i * 0.1}s` }} /></div>
              </div>))}
          </div>
        </div>
        <div className="gl cd">
          <h3 style={{ fontSize: 19 }}>Task status</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 20, flexWrap: 'wrap' }}>
            <svg width="124" height="124" viewBox="0 0 56 56" role="img" aria-label={`${tt} tasks: ${tasks.map((t) => `${t.n} ${t.label}`).join(', ')}`}>
              <circle cx="28" cy="28" r="22" fill="none" style={{ stroke: 'var(--tx)' }} strokeWidth="7" />
              {tt > 0 && tasks.map((t) => { const p = (t.n / tt) * 100, off = acc; acc += p; return <circle key={t.label} className="rgc" cx="28" cy="28" r="22" fill="none" strokeWidth="7" pathLength="100" transform="rotate(-90 28 28)" strokeDasharray={`${p} ${100 - p}`} strokeDashoffset={-off} style={{ stroke: t.color }} />; })}
              <text x="28" y="31" textAnchor="middle" style={{ fill: 'var(--ink)', fontSize: 9, fontWeight: 600 }}>{tt}</text>
            </svg>
            <div style={{ display: 'grid', gap: 12, fontSize: 14 }}>{tasks.map((t) => <div key={t.label} style={{ display: 'flex', gap: 10, alignItems: 'center' }}><i className="dot" style={{ background: t.color }} /><span>{t.label}</span><span className="mut">{tt ? Math.round((t.n / tt) * 100) : 0}%</span></div>)}</div>
          </div>
        </div>
        <div className="gl cd">
          <h3 style={{ fontSize: 19 }}>Activity</h3>
          <div style={{ display: 'grid', gap: 4, marginTop: 14 }}>
            {feed.length === 0 && <span className="mut" style={{ fontSize: 14 }}>No activity yet.</span>}
            {feed.map((f) => (
              <div key={f.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '9px 0', fontSize: 14, lineHeight: 1.4 }}>
                <i className="dot" style={{ background: f.color ?? 'var(--ac)', marginTop: 6 }} /><span style={{ flex: 1, overflowWrap: 'anywhere' }}>{f.text}</span><span className="mut" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{f.when}</span>
              </div>))}
          </div>
        </div>
      </div>
    </>
  );
}
