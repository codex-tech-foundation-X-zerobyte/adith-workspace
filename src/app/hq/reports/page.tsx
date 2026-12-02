import Link from 'next/link';
import { PageHead } from '@/components/ws/Bits';
import { REPORTS, reportData, reportKey } from '@/lib/reportsData';

// Reports (design view 20): a small library, a 12 month chart and a table by company. Scheduled email exports are not built (they need a mail sender).
export default async function Reports({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const key = reportKey((await searchParams).r), d = await reportData(key), peak = Math.max(1, ...d.months.map((m) => m.n));
  return (
    <>
      <PageHead title="Reports" sub="Group and company reports, live from your data." right={<a className="pb pri" href={`/hq/reports/export?r=${key}`}>Export CSV</a>} />
      <div className="stg rpg">
        <div className="gl" style={{ padding: 14 }}>
          <div className="mono mut" style={{ margin: '4px 8px 12px' }}>Library</div>
          {(Object.keys(REPORTS) as (keyof typeof REPORTS)[]).map((k) => <Link key={k} href={`/hq/reports?r=${k}`} className={`fo${k === key ? ' on' : ''}`} style={{ textDecoration: 'none', padding: 12 }}><span style={{ flex: 1 }}><div style={{ fontSize: 14, color: 'var(--ink)' }}>{REPORTS[k].name}</div><div style={{ fontSize: 12 }}>{REPORTS[k].note}</div></span></Link>)}
        </div>
        <div className="gl cd">
          <h3 style={{ fontSize: 24 }}>{d.def.name}</h3>
          <div className="mut" style={{ fontSize: 13, marginTop: 6 }}>Last 12 months · the whole group · {d.total} in total</div>
          <div role="img" aria-label={`${d.def.name} per month`} style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 160, marginTop: 24 }}>
            {d.months.map((m) => <div key={m.key} style={{ flex: 1, textAlign: 'center' }}><div title={`${m.n}`} style={{ height: `${Math.max(3, (m.n / peak) * 130)}px`, background: 'var(--ac)', opacity: m.n ? 1 : .25, borderRadius: '5px 5px 0 0' }} /><div className="mut" style={{ fontSize: 11, marginTop: 6 }}>{m.label}</div></div>)}
          </div>
          <div style={{ marginTop: 28 }}>
            <div className="tr mono mut" style={{ gridTemplateColumns: '2fr 1fr 1fr 1fr', fontSize: 11, borderTop: 0 }}><span>Company</span><span>Total</span><span>Done</span><span>Done %</span></div>
            {d.companies.map((c) => <div key={c.name} className="tr" style={{ gridTemplateColumns: '2fr 1fr 1fr 1fr' }}><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><i className="dot" style={{ background: c.accent }} />{c.name}</span><span>{c.total}</span><span>{c.done}</span><span>{c.total ? Math.round((c.done / c.total) * 100) : 0}%</span></div>)}
          </div>
        </div>
      </div>
    </>
  );
}
