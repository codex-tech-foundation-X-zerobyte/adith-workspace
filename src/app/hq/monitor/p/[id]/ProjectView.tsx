import Link from 'next/link';
import { PageHead } from '@/components/ws/Bits';
import { PulseChart, Bars, DayBars } from '@/components/ws/DashCharts';
import type { ProjectDetail } from '@/lib/dashData';
import { analyse, bytesText, lagosDay, lagosTime, minutesText, naira, nairaShort, pctText, RANGES, spikes, sumPeriods, type Range } from '@/lib/dashMath';
import { setDomainExpiry, pingProject } from '../../actions';

const TONE = { good: 'var(--cb)', warn: '#F5B544', bad: 'var(--no)', none: 'var(--mut)' } as const;
const SEV: Record<string, string> = { critical: 'var(--no)', high: 'var(--no)', medium: '#F5B544', low: 'var(--mut)' };
const SECK: Record<string, string> = { failed_login: 'Failed logins', rate_limit: 'Blocked by rate limit', bot: 'Bot traffic', admin_action: 'Admin action', key_use: 'Key use', other: 'Other' };
const daysLeft = (iso: string | null) => (iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000) : null);
const dur = (a: string, b: string | null) => minutesText((new Date(b ?? Date.now()).getTime() - new Date(a).getTime()) / 60000);

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return <section className="gl cd stg"><h3 style={{ fontSize: 19 }}>{title}</h3>{sub && <div className="mut" style={{ fontSize: 13, margin: '4px 0 0' }}>{sub}</div>}<div style={{ marginTop: 14 }}>{children}</div></section>;
}
function Num({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div><div className="mut" style={{ fontSize: 12 }}>{label}</div><div style={{ fontSize: 26, letterSpacing: '-.03em', marginTop: 4 }}>{value}</div>{note && <div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{note}</div>}</div>;
}
function Usage({ label, used, limit }: { label: string; used: number | null; limit: number | null }) {
  const r = used != null && limit ? used / limit : null, c = r == null ? 'var(--mut)' : r >= 0.95 ? 'var(--no)' : r >= 0.8 ? '#F5B544' : 'var(--cb)';
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{label}</span><span className="mut">{bytesText(used)}{limit ? ` of ${bytesText(limit)}` : ''}{r != null ? ` · ${Math.round(r * 100)}%` : ''}</span></div>
      <div role="img" aria-label={`${label} usage`} style={{ height: 8, borderRadius: 4, background: 'var(--gb)', overflow: 'hidden' }}><div style={{ width: `${Math.min(100, (r ?? 0) * 100)}%`, height: '100%', background: c }} /></div>
    </div>
  );
}

// One project in full: pulse, uptime, errors, revenue, visitors, security and infrastructure (Super dashboard).
export default function ProjectView({ d, sp }: { d: ProjectDetail; sp: { saved?: string; error?: string; ping?: string; ms?: string; code?: string; why?: string } }) {
  const range = d.range;
  const { project: p, summary: s } = d, sp2 = spikes(d.pulse), spikeAt = new Set(sp2.map((b) => b.bucket)), an = analyse(s, d.hourly24, d.latestCheck);
  const checks = !!p.url, today = lagosDay();
  // the last 30 Lagos days, filled in so a quiet day still shows
  const dayKeys = Array.from({ length: 30 }, (_, i) => lagosDay(Date.now() - (29 - i) * 86400000));
  const dmap = new Map(d.daily.map((r) => [r.day, r])), hist = new Map(d.days.map((x) => [x.day, x]));
  const series = (f: (r: NonNullable<ReturnType<typeof dmap.get>>) => number) => dayKeys.map((k) => ({ key: k, value: dmap.get(k) ? f(dmap.get(k)!) : 0 }));
  const rev = sumPeriods(d.daily, today, (r) => r.revenue_kobo), txn = sumPeriods(d.daily, today, (r) => r.revenue_txn), ref = sumPeriods(d.daily, today, (r) => r.refund_kobo);
  const sum30 = (f: (r: (typeof d.daily)[number]) => number) => d.daily.filter((r) => r.day >= dayKeys[0]).reduce((n, r) => n + f(r), 0);
  const reportsRevenue = d.daily.some((r) => r.revenue_txn > 0 || r.subs_new > 0 || r.subs_active != null || r.refund_txn > 0);
  const reportsTraffic = d.daily.some((r) => r.visits > 0 || r.signups > 0 || r.active_users != null);
  const latestActive = [...d.daily].reverse().find((r) => r.active_users != null)?.active_users ?? null, latestSubs = [...d.daily].reverse().find((r) => r.subs_active != null)?.subs_active ?? null;
  const v30 = sum30((r) => r.unique_visitors) || sum30((r) => r.visits), su30 = sum30((r) => r.signups), pay30 = sum30((r) => r.paying_new);
  const att = (k: 'failed_logins' | 'rate_limited' | 'bot_hits') => ({ today: dmap.get(today)?.[k] ?? 0, week: d.daily.filter((r) => r.day >= d.today30.since7).reduce((n, r) => n + r[k], 0) });
  const fl = att('failed_logins'), rl = att('rate_limited'), bt = att('bot_hits');
  const ssl = daysLeft(p.ssl_expires_at), dom = p.domain_expires_at ? Math.ceil((new Date(p.domain_expires_at + 'T00:00:00Z').getTime() - Date.now()) / 86400000) : null;
  const errTotal = d.errorHours.reduce((n, h) => n + h.errors, 0);
  const rangeLink = (r: Range) => <Link key={r} href={`/hq/monitor/p/${p.id}?range=${r}`} className={range === r ? 'on' : ''}>{r}</Link>;
  const expiryChip = (label: string, left: number | null) => left == null ? null : <span className="chip" style={{ color: left < 0 ? 'var(--no)' : left <= 7 ? 'var(--no)' : left <= 30 ? '#F5B544' : 'var(--mut)' }}>{label} {left < 0 ? 'expired' : `in ${left} days`}</span>;

  return (
    <>
      <PageHead title={p.name} sub={`${d.company.name} · ${p.kind}${p.url ? ' · ' + p.url.replace(/^https:\/\//, '') : ''}`}
        right={<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>{p.url && !p.paused && <form action={pingProject.bind(null, p.id)}><button className="pb pri" type="submit">Ping now</button></form>}<Link href="/hq/monitor" className="pb">All projects</Link></div>} />
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Saved.</p>}
      {sp.ping === 'ok' && <p role="status" style={{ color: 'var(--cb)', margin: '0 8px' }}>Ping passed just now{sp.code ? ` — site answered ${sp.code}` : ''}{sp.ms ? ` in ${sp.ms} ms` : ''}.</p>}
      {sp.ping === 'down' && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>Ping failed just now{sp.why ? ` — ${sp.why}` : ''}</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That date was not accepted. Use a real date, or leave it empty to clear it.</p>}

      <div className="gl cd stg" style={{ display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><i className="dot" style={{ background: TONE[an.tone], width: 12, height: 12 }} /><div><div style={{ fontSize: 20 }}>{p.paused ? 'Paused' : an.verdict}</div><div className="mut" style={{ fontSize: 13 }}>{p.last_checked_at ? `Last checked ${lagosTime(p.last_checked_at)} (Lagos time)` : p.last_seen_at ? `Last signal ${lagosTime(p.last_seen_at)} (Lagos time)` : 'Nothing received yet'}</div></div></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{expiryChip('SSL expires', ssl)}{expiryChip('Domain renews', dom)}</div>
      </div>

      <div className="g4 stg">
        {[['Uptime, 24 hours', pctText(s?.up_24h)], ['Uptime, 7 days', pctText(s?.up_7d)], ['Uptime, 30 days', pctText(s?.up_30d)], ['Downtime, 30 days', minutesText(s?.downtime_min_30d ?? 0)]].map(([l, v]) => (
          <div key={l} className="gl cd"><div className="mut" style={{ fontSize: 13 }}>{l}</div><div style={{ fontSize: 30, letterSpacing: '-.04em', marginTop: 10 }}>{checks ? v : '–'}</div></div>))}
      </div>
      {!checks && <p className="mut" style={{ margin: '0 8px', fontSize: 14 }}>This project has no website address, so uptime is not measured. Add one in Setup to start checking it every {p.interval_minutes} minutes.</p>}

      <div className="g2 stg" style={{ alignItems: 'start' }}>
        <section className="gl cd">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><h3 style={{ fontSize: 19 }}>Response time</h3><div className="seg" role="group" aria-label="Time range">{(['24h', '7d', '30d'] as Range[]).map(rangeLink)}</div></div>
          <div className="mut" style={{ fontSize: 13, margin: '4px 0 14px' }}>{RANGES[range].label}{RANGES[range].bucket > 1 ? `, ${RANGES[range].bucket} hours per point` : ', hour by hour'}. Rings mark spikes, red ticks mark failed checks.</div>
          <PulseChart data={d.pulse} spikeAt={spikeAt} label={`Response time, ${RANGES[range].label}`} />
          <div className="mut" style={{ fontSize: 12, marginTop: 10 }}>{sp2.length ? `${sp2.length} spike${sp2.length === 1 ? '' : 's'} in this range.` : 'No spikes in this range.'}</div>
        </section>
        <section className="gl cd">
          <h3 style={{ fontSize: 19 }}>Analysis</h3>
          <div style={{ fontSize: 15, margin: '12px 0', color: TONE[an.tone] }}>{an.verdict}</div>
          <div style={{ display: 'grid', gap: 8, fontSize: 14 }}>{an.lines.map((l) => <div key={l} className="mut">{l}</div>)}{an.lines.length === 0 && <div className="mut">Numbers appear here after the first few checks.</div>}</div>
        </section>
      </div>

      <Card title="History, last 30 days" sub="Each square is a day: green fully up, amber some failures, red mostly down, grey not checked.">
        <DayBars label="Daily uptime, last 30 days" days={dayKeys.map((k) => hist.get(k) ?? { day: k, ok_n: 0, failed_n: 0 })} />
      </Card>

      <Card title="Revenue" sub="Reported by the project itself. This dashboard only reports money, it never moves it.">
        {!reportsRevenue ? <div className="mut" style={{ fontSize: 14, lineHeight: 1.6 }}>This project has not reported revenue yet. Its own payment webhook can send a <code>revenue</code> event with the amount in kobo; the setup is on the Setup tab.</div> : (
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="g4"><Num label="Today" value={naira(rev.today)} note={`${txn.today} payment${txn.today === 1 ? '' : 's'}`} /><Num label="This week" value={naira(rev.week)} note={`${txn.week} payments`} /><Num label="This month" value={naira(rev.month)} note={`${txn.month} payments`} /><Num label="Average payment" value={txn.month ? naira(Math.round(rev.month / txn.month)) : '–'} note="this month" /></div>
            <Bars items={series((r) => r.revenue_kobo)} fmt={(v, k) => `${k}: ${naira(v)}`} label="Revenue per day, last 30 days" />
            <div className="g4"><Num label="Refunds this month" value={naira(ref.month)} /><Num label="Paying subscribers" value={latestSubs == null ? '–' : String(latestSubs)} /><Num label="New subscribers, 30 days" value={String(sum30((r) => r.subs_new))} /><Num label="Churned, 30 days" value={String(sum30((r) => r.subs_churned))} /></div>
          </div>)}
      </Card>

      <Card title="Visitors and users" sub="Daily figures reported by the project.">
        {!reportsTraffic ? <div className="mut" style={{ fontSize: 14, lineHeight: 1.6 }}>This project has not reported visitors or signups yet.</div> : (
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="g4"><Num label="Visits today" value={String(dmap.get(today)?.visits ?? 0)} note={`${dmap.get(today)?.unique_visitors ?? 0} unique`} /><Num label="Signups, 30 days" value={String(su30)} /><Num label="Active users" value={latestActive == null ? '–' : String(latestActive)} note="latest report" /><Num label="Visits, 30 days" value={sum30((r) => r.visits).toLocaleString('en-NG')} /></div>
            <Bars items={series((r) => r.visits)} fmt={(v, k) => `${k}: ${v} visits`} label="Visits per day, last 30 days" />
            <div><div className="mono mut" style={{ marginBottom: 8 }}>Funnel, 30 days</div>
              <div className="g4">
                <Num label="Visitors" value={v30.toLocaleString('en-NG')} />
                <Num label="Signed up" value={String(su30)} note={v30 ? `${((su30 / v30) * 100).toFixed(1)}% of visitors` : undefined} />
                <Num label="Paying" value={String(pay30)} note={su30 ? `${((pay30 / su30) * 100).toFixed(1)}% of signups` : undefined} />
              </div></div>
            <div className="g2">
              <div><div className="mono mut" style={{ marginBottom: 8 }}>Top pages, 7 days</div>{d.topPages.map(([n, h]) => <div key={n} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{n}</span><span className="mut">{h}</span></div>)}{d.topPages.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Not reported.</div>}</div>
              <div><div className="mono mut" style={{ marginBottom: 8 }}>Traffic sources, 7 days</div>{d.topSources.map(([n, h]) => <div key={n} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span>{n}</span><span className="mut">{h}</span></div>)}{d.topSources.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Not reported.</div>}</div>
            </div>
          </div>)}
      </Card>

      <Card title="Errors" sub={`${errTotal} error${errTotal === 1 ? '' : 's'} in the last 24 hours.`}>
        <Bars items={Array.from({ length: 24 }, (_, i) => { const h = Math.floor((Date.now() - (23 - i) * 3600000) / 3600000) * 3600000; return { key: new Date(h).toISOString(), value: d.errorHours.find((x) => new Date(x.hour).getTime() === h)?.errors ?? 0 }; })} fmt={(v, k) => `${lagosTime(k)}: ${v} error${v === 1 ? '' : 's'}`} label="Errors per hour, last 24 hours" color="var(--no)" />
        <div style={{ marginTop: 14 }}>{d.errors.map((e) => <div key={e.fingerprint} style={{ display: 'flex', gap: 12, justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><div style={{ minWidth: 0 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.message}</div><div className="mut" style={{ fontSize: 12 }}>First seen {lagosTime(e.first_seen)} · last seen {lagosTime(e.last_seen)}</div></div><span className="chip">{Number(e.count).toLocaleString('en-NG')}</span></div>)}{d.errors.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No errors recorded.</div>}</div>
      </Card>

      <Card title="Attacks and security" sub="Counts reported by the project. Nothing personal is stored.">
        <div className="g4"><Num label="Failed logins today" value={String(fl.today)} note={`${fl.week} in 7 days`} /><Num label="Blocked by rate limit" value={String(rl.today)} note={`${rl.week} in 7 days`} /><Num label="Bot traffic" value={String(bt.today)} note={`${bt.week} in 7 days`} /><Num label="SSL certificate" value={ssl == null ? '–' : ssl < 0 ? 'Expired' : `${ssl} days`} /></div>
        <div style={{ marginTop: 16 }}>{d.security.map((e) => <div key={e.id} style={{ display: 'flex', gap: 12, padding: '8px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span className="mut" style={{ width: 120, flex: 'none' }}>{lagosTime(e.at)}</span><span style={{ flex: 1 }}>{SECK[e.kind] ?? e.kind}{e.count > 1 ? ` x ${e.count}` : ''}{e.note ? <span className="mut"> · {e.note}</span> : null}</span></div>)}{d.security.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No security events reported.</div>}</div>
        <form action={setDomainExpiry.bind(null, p.id)} style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap', marginTop: 18 }}>
          <div style={{ display: 'grid', gap: 6 }}><label className="mono mut" htmlFor="de">Domain renews on</label><input id="de" name="domain_expires" type="date" defaultValue={p.domain_expires_at ?? ''} /></div>
          <button className="pb" type="submit">Save date</button>
        </form>
      </Card>

      <Card title="Infrastructure" sub={d.infra ? `Last reported ${lagosTime(d.infra.updated_at)} (Lagos time).` : undefined}>
        {!d.infra ? <div className="mut" style={{ fontSize: 14, lineHeight: 1.6 }}>This project has not reported infrastructure yet (database size, storage, bandwidth, scheduled jobs, dependencies).</div> : (
          <div style={{ display: 'grid', gap: 18 }}>
            <div style={{ display: 'grid', gap: 14 }}><Usage label="Database" used={d.infra.db_bytes} limit={d.infra.db_limit_bytes} /><Usage label="Storage" used={d.infra.storage_bytes} limit={d.infra.storage_limit_bytes} /><Usage label="Bandwidth" used={d.infra.bandwidth_bytes} limit={d.infra.bandwidth_limit_bytes} /></div>
            {d.infra.jobs.length > 0 && <div><div className="mono mut" style={{ marginBottom: 8 }}>Scheduled jobs</div>{d.infra.jobs.map((j) => <div key={j.name} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><i className="dot" style={{ background: j.ok ? 'var(--cb)' : 'var(--no)' }} /><span style={{ flex: 1 }}>{j.name}</span><span className="mut" style={{ fontSize: 12 }}>{j.ok ? 'Working' : 'Failing'}{j.last_ok ? ` · last success ${lagosTime(j.last_ok)}` : ''}</span></div>)}</div>}
            {d.infra.deps.length > 0 && <div><div className="mono mut" style={{ marginBottom: 8 }}>Dependencies</div>{d.infra.deps.map((x) => <div key={x.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span>{x.name} <span className="mut">{x.version}</span></span>{x.latest && x.latest !== x.version ? <span className="chip" style={{ color: '#F5B544' }}>Update to {x.latest}</span> : <span className="mut" style={{ fontSize: 12 }}>Up to date</span>}</div>)}</div>}
          </div>)}
      </Card>

      <Card title="Incident timeline">
        {d.incidents.map((i) => <div key={i.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14, flexWrap: 'wrap' }}>
          <span className="chip" style={{ color: SEV[i.severity] }}>{i.severity[0].toUpperCase() + i.severity.slice(1)}</span>
          <div style={{ flex: 1, minWidth: 180 }}><div>{i.title}</div><div className="mut" style={{ fontSize: 12 }}>Started {lagosTime(i.opened_at)}{i.resolved_at ? ` · recovered ${lagosTime(i.resolved_at)}` : ''}{i.root_cause ? ` · ${i.root_cause}` : ''}</div></div>
          <span className="chip" style={{ color: i.resolved_at ? 'var(--cb)' : 'var(--no)' }}>{i.resolved_at ? `Down ${dur(i.opened_at, i.resolved_at)}` : `Still open, ${dur(i.opened_at, null)}`}</span>
        </div>)}
        {d.incidents.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No incidents recorded.</div>}
      </Card>
    </>
  );
}
