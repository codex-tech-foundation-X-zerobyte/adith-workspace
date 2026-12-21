import Link from 'next/link';
import type { getAccess } from '@/lib/access';
import { PageHead } from '@/components/ws/Bits';
import type { Health, MProject, MIncident, UptimeDay } from '@/lib/monitorData';
import type { groupDash } from '@/lib/dashData';
import { lagosTime as when, naira, nairaShort, sumPeriods } from '@/lib/dashMath';
import NewKeyForm from './NewKeyForm';
import { registerProject, setPaused, revokeKey, updateIncident, checkNow, deleteMonitorProject, saveTelegram, testTelegram, deleteTelegram } from './actions';
import type { TelegramChannel } from '@/lib/telegramAlerts';
import ConfirmDelete from '@/components/ws/ConfirmDelete';

const HC: Record<Health, { t: string; c: string }> = { healthy: { t: 'Healthy', c: 'var(--cb)' }, degraded: { t: 'Degraded', c: '#F5B544' }, critical: { t: 'Critical', c: 'var(--no)' }, down: { t: 'No signal', c: 'var(--no)' }, nodata: { t: 'No data yet', c: 'var(--mut)' }, paused: { t: 'Paused', c: 'var(--mut)' } };
const SEV = { critical: 'var(--no)', high: 'var(--no)', medium: '#F5B544', low: 'var(--mut)' } as const;
const STATUS: Record<string, string> = { open: 'Open', acknowledged: 'Acknowledged', investigating: 'Investigating', fixing: 'Fix in progress', monitoring: 'Monitoring', resolved: 'Resolved' };
const ESC = ['', 'Escalated to company admin', 'Escalated to group admin'];

function Spark({ v }: { v: number[] }) {
  const max = Math.max(1, ...v), pts = v.map((n, i) => `${(i / 23) * 100},${28 - (n / max) * 26}`).join(' ');
  return <svg viewBox="0 0 100 30" width="100%" height="30" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="var(--ac)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

export type MonitorSp = { tab?: string; i?: string; error?: string; saved?: string; added?: string; checked?: string; down?: string; telegram?: string };
type Props = { sp: MonitorSp; a: Awaited<ReturnType<typeof getAccess>>; projects: MProject[]; incidents: MIncident[]; uptime: UptimeDay[]; dash: Awaited<ReturnType<typeof groupDash>>; base?: string; title?: string; sub?: string; fixedCompany?: string | null; telegram?: TelegramChannel | null };

// Super monitor (design view 15) with the Super dashboard rollup on top. Data is loaded by page.tsx; this only draws it.
export default function MonitorView({ sp, a, projects, incidents, uptime, dash, base = '/hq/monitor', title = 'Super monitor', sub = 'Every monitored project across all companies. Each company also has its own monitor inside that company.', fixedCompany, telegram }: Props) {
  const setup = sp.tab === 'setup', live = incidents.filter((i) => i.status !== 'resolved');
  const sel = incidents.find((i) => i.id === sp.i) ?? live[0];
  const bad = projects.filter((p) => ['critical', 'down'].includes(p.health)).length, warn = projects.filter((p) => p.health === 'degraded').length;
  const banner = projects.length === 0 ? ['No projects are reporting yet', 'Register a project on the Setup tab and send it a key.', 'var(--mut)']
    : bad ? [`${bad} project${bad === 1 ? ' needs' : 's need'} attention`, `${live.length} open incident${live.length === 1 ? '' : 's'} open.`, 'var(--no)']
    : warn ? [`${warn} project${warn === 1 ? ' is' : 's are'} degraded`, `${live.length} open incident${live.length === 1 ? '' : 's'}.`, 'var(--ac)']
    : ['All projects healthy', 'No open incidents.', 'var(--cb)'];
  const names = new Map(projects.map((p) => [p.id, p])), RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
  const rev = sumPeriods(dash.rows, dash.today, (r) => r.revenue_kobo), vis = sumPeriods(dash.rows, dash.today, (r) => r.visits), uniq = sumPeriods(dash.rows, dash.today, (r) => r.unique_visitors), sig = sumPeriods(dash.rows, dash.today, (r) => r.signups);
  const lastActive = new Map<string, number>(); for (const r of [...dash.rows].sort((x, y) => x.day.localeCompare(y.day))) if (r.active_users != null) lastActive.set(r.project_id, r.active_users);
  const activeUsers = [...lastActive.values()].reduce((n, v) => n + v, 0), reporting = dash.rows.some((r) => r.revenue_txn > 0 || r.visits > 0 || r.signups > 0);
  const todayBy = (id: string) => { const r = dash.rows.filter((x) => x.project_id === id && x.day === dash.today); return { rev: r.reduce((n, x) => n + x.revenue_kobo, 0), visits: r.reduce((n, x) => n + x.visits, 0) }; };
  const attention = dash.signals.filter((g) => names.has(g.project_id)).sort((x, y) => RANK[x.severity] - RANK[y.severity]);
  const flash = sp.telegram ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.telegram === 'connected' ? 'Telegram connected. A confirmation message was sent to your bot chat.' : sp.telegram === 'tested' ? 'Test message sent to Telegram.' : 'Telegram alerts disconnected. The bot token was deleted.'}</p> : sp.checked ? <p role="status" style={{ color: sp.down && sp.down !== '0' ? 'var(--no)' : 'var(--ac)', margin: '0 8px' }}>Checked {sp.checked} site{sp.checked === '1' ? '' : 's'}{sp.down && sp.down !== '0' ? `; ${sp.down} did not answer properly.` : '; all answered.'}</p> : sp.error ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.error === 'dup' ? 'That company already has a project with this name.' : sp.error === '1' ? 'That did not work. Check your access.' : sp.error}</p> : sp.saved ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Incident updated.</p> : sp.added ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Project registered. Now create a key for it.</p> : null;
  return (
    <>
      <PageHead title={title} sub={sub}
        right={<div className="seg"><Link href={base} className={!setup ? 'on' : ''}>Overview</Link><Link href={`${base}?tab=setup`} className={setup ? 'on' : ''}>Setup</Link></div>} />
      {flash}
      {!setup && (
        <>
          <div className="gl cd stg" style={{ display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><i className="dot" style={{ background: banner[2], width: 12, height: 12 }} /><div><div style={{ fontSize: 20 }}>{banner[0]}</div><div className="mut" style={{ fontSize: 13 }}>{banner[1]}</div></div></div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><span className="chip">Last 90 days</span>{a?.isHq && projects.some((p) => p.url) && <form action={checkNow}><button className="pb pri" style={{ height: 36 }}>Check now</button></form>}</div>
          </div>
          <div className="g4 stg">
            {[['Revenue today', naira(rev.today), `${nairaShort(rev.month)} this month`], ['Visitors today', String(uniq.today || vis.today), `${vis.month.toLocaleString('en-NG')} visits this month`], ['Signups this month', String(sig.month), `${sig.today} today`], ['Active users', lastActive.size ? String(activeUsers) : '–', 'latest reports, all projects']].map(([l, v, n]) => (
              <div key={l} className="gl cd"><div className="mut" style={{ fontSize: 13 }}>{l}</div><div style={{ fontSize: 30, letterSpacing: '-.04em', marginTop: 10 }}>{v}</div><div className="mut" style={{ fontSize: 12, marginTop: 6 }}>{n}</div></div>))}
          </div>
          {!reporting && <p className="mut" style={{ margin: '0 8px', fontSize: 13 }}>No project has reported revenue, visitors or signups yet. Totals fill in as projects start sending those events. Connect a project by hand on the Setup tab: register it, create its API key, then paste the injection file into that project.</p>}
          <div className="g2 stg" style={{ alignItems: 'start' }}>
            <div className="gl cd"><h3 style={{ fontSize: 19 }}>Revenue tracking</h3>
              <div style={{ display: 'grid', marginTop: 10 }}>
                {projects.map((pr) => { const t = todayBy(pr.id); const month = dash.rows.filter((x) => x.project_id === pr.id).reduce((n, x) => n + x.revenue_kobo, 0); return (
                  <Link key={pr.id} href={`/hq/monitor/p/${pr.id}`} style={{ display: 'flex', gap: 12, justifyContent: 'space-between', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14, color: 'inherit', textDecoration: 'none', flexWrap: 'wrap' }}>
                    <span>{pr.name}<span className="mut" style={{ fontSize: 12 }}> · {pr.company}</span></span>
                    <span className="mut" style={{ fontSize: 13 }}>{month > 0 || t.rev > 0 ? `${naira(t.rev)} today · ${nairaShort(month)} this month` : 'No revenue reported yet'}</span>
                  </Link>); })}
                {projects.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No connected projects yet.</div>}
              </div></div>
            <div className="gl cd"><h3 style={{ fontSize: 19 }}>Connected projects</h3>
              <div style={{ display: 'grid', marginTop: 10 }}>
                {projects.map((pr) => { const keys = pr.keys.filter((k) => !k.revoked_at).length; return (
                  <div key={pr.id} style={{ display: 'flex', gap: 12, justifyContent: 'space-between', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14, flexWrap: 'wrap' }}>
                    <span>{pr.name}<span className="mut" style={{ fontSize: 12 }}> · {pr.company}</span></span>
                    <span className="chip" style={{ color: keys ? 'var(--cb)' : 'var(--no)' }}>{keys ? `${keys} API key${keys === 1 ? '' : 's'} connected` : 'No API key yet'}</span>
                  </div>); })}
                {projects.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Nothing connected yet.</div>}
              </div>
              <Link className="pb pri" href={`${base}?tab=setup`} style={{ marginTop: 14 }}>Connect a project manually</Link>
              <p className="mut" style={{ fontSize: 12, lineHeight: 1.6 }}>Register the project, create its API key, download the injection file and add it to that project. Revenue then shows here automatically.</p>
            </div>
          </div>
          <div className="gl cd stg"><h3 style={{ fontSize: 19 }}>Needs attention</h3>
            <div style={{ display: 'grid', marginTop: 10 }}>
              {attention.slice(0, 10).map((g, i) => { const pr = names.get(g.project_id)!; return (
                <Link key={`${g.project_id}${g.kind}${i}`} href={`/hq/monitor/p/${g.project_id}`} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14, color: 'inherit', textDecoration: 'none', flexWrap: 'wrap' }}>
                  <span className="chip" style={{ color: SEV[g.severity] }}>{g.severity[0].toUpperCase() + g.severity.slice(1)}</span>
                  <span style={{ flex: 1, minWidth: 180 }}><span>{pr.name}</span><span className="mut" style={{ fontSize: 12 }}> · {pr.company}</span><div className="mut" style={{ fontSize: 13 }}>{g.detail}</div></span>
                </Link>); })}
              {attention.length === 0 && <div className="mut" style={{ fontSize: 14 }}>Nothing needs attention right now.</div>}
              {attention.length > 10 && <div className="mut" style={{ fontSize: 12, paddingTop: 10 }}>And {attention.length - 10} more. Open a project to see everything for it.</div>}
            </div></div>
          <div className="g4 stg">
            {projects.map((p) => (
              <div key={p.id} className="gl cd">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><Link href={`/hq/monitor/p/${p.id}`} style={{ fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'inherit', textDecoration: 'none' }}>{p.name}</Link><i className="dot" title={HC[p.health].t} style={{ background: HC[p.health].c }} /></div>
                <div className="mut" style={{ fontSize: 12, margin: '4px 0 12px' }}>{p.company} · {HC[p.health].t}{p.url ? ` · ${p.up24 == null ? 'no checks yet' : `${(p.up24 * 100).toFixed(p.up24 === 1 ? 0 : 1)}% up (24 h)`}` : ''}</div>{p.url && <div className="mut" style={{ fontSize: 12, margin: '-6px 0 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.url.replace(/^https:\/\//, '')}{p.lastChecked ? ` · checked ${when(p.lastChecked)}` : ''}</div>}
                <Spark v={p.spark} />
                <div style={{ fontSize: 22, marginTop: 8 }}>{p.latency != null ? `${p.latency} ms` : '–'}</div>{(() => { const t = todayBy(p.id); return (t.rev > 0 || t.visits > 0) ? <div className="mut" style={{ fontSize: 12, marginTop: 6 }}>{t.rev > 0 ? `${naira(t.rev)} today` : ''}{t.rev > 0 && t.visits > 0 ? ' · ' : ''}{t.visits > 0 ? `${t.visits} visits` : ''}</div> : null; })()}
              </div>))}
          </div>
          <div className="g2 stg" style={{ alignItems: 'start' }}>
            <div className="gl cd"><h3 style={{ fontSize: 19 }}>Incidents</h3>
              <div style={{ display: 'grid', marginTop: 12 }}>
                {incidents.slice(0, 12).map((i) => (
                  <div key={i.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14, background: sel?.id === i.id ? 'var(--gh)' : undefined }}>
                    <span className="chip" style={{ color: SEV[i.severity] }}>{i.severity[0].toUpperCase() + i.severity.slice(1)}</span>
                    <Link href={`${base}?i=${i.id}`} style={{ flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}><div>{i.title}</div><div className="mut" style={{ fontSize: 12 }}>{i.company} · {i.project} · {when(i.openedAt)}{i.level && i.status === 'open' ? ` · ${ESC[i.level]}` : ''}</div></Link>
                    {i.status === 'open' ? <form action={updateIncident.bind(null, i.id)}><input type="hidden" name="status" value="acknowledged" /><button className="pb" style={{ height: 32 }}>Acknowledge</button></form>
                      : <span className="chip" style={{ color: i.status === 'resolved' ? 'var(--cb)' : 'var(--ac)' }}>{i.status === 'acknowledged' ? '✓ Acknowledged' : STATUS[i.status]}</span>}
                  </div>))}
                {incidents.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No incidents recorded.</div>}
              </div></div>
            <div className="gl cd"><h3 style={{ fontSize: 19 }}>Uptime</h3>
              <div role="img" aria-label="Uptime for the last 90 days" className="bars" style={{ '--n': 45, margin: '16px 0' } as React.CSSProperties}>
                {uptime.map((d) => <i key={d.day} title={`${d.day}: ${d.pct == null ? 'nothing monitored' : Math.round(d.pct * 100) + '% of signals received'}`} style={{ aspectRatio: '1/1.6', borderRadius: 3, background: d.pct == null ? 'var(--tx)' : d.pct >= 0.9 ? 'var(--cb)' : d.pct >= 0.5 ? 'var(--ac)' : 'var(--no)' }} />)}
              </div>
              <div className="mut" style={{ fontSize: 13, lineHeight: 1.6 }}>Each square is a day: signals received against signals expected. Incidents nobody acknowledges escalate to the company admin first, then the group admin.</div></div>
          </div>
          {sel && (
            <div className="gl cd stg">
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><span className="chip" style={{ color: SEV[sel.severity] }}>{sel.severity}</span><span className="chip">{STATUS[sel.status]}</span><span className="mut" style={{ fontSize: 13 }}>{sel.company} · {sel.project} · opened {when(sel.openedAt)}</span></div>
              <h3 style={{ fontSize: 22, margin: '14px 0 18px' }}>{sel.title}</h3>
              {sel.rootCause && <p className="mut" style={{ margin: '0 0 14px' }}>Root cause: {sel.rootCause}</p>}
              {sel.status !== 'resolved' && (
                <form action={updateIncident.bind(null, sel.id)} style={{ display: 'grid', gap: 10, maxWidth: 560 }}>
                  <label className="mono mut" htmlFor="st">Move to</label>
                  <select id="st" name="status" defaultValue="investigating">{['acknowledged', 'investigating', 'fixing', 'monitoring', 'resolved'].map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select>
                  <label className="mono mut" htmlFor="nt">Note (optional)</label><textarea id="nt" name="note" rows={2} maxLength={2000} />
                  <label className="mono mut" htmlFor="rc">Root cause (needed to resolve)</label><textarea id="rc" name="root_cause" rows={2} maxLength={1000} />
                  <button className="pb pri" type="submit">Update incident</button>
                </form>)}
            </div>)}
        </>)}
      {setup && (
        <div className="g2 stg" style={{ alignItems: 'start' }}>
          <div className="gl cd"><h3 style={{ fontSize: 19 }}>Connected projects</h3>
            <div style={{ marginTop: 12 }}>
              {projects.map((p) => (
                <div key={p.id} style={{ padding: '12px 0', borderTop: '1px solid var(--gb)', display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}><span>{p.name} <span className="mut" style={{ fontSize: 12 }}>· {p.company} · {p.kind} · every {p.interval} min{p.url ? ` · ${p.url.replace(/^https:\/\//, '')}` : ''}</span></span>
                    <span style={{ display: 'flex', gap: 8 }}><form action={setPaused.bind(null, p.id, !p.paused)}><button className="pb" style={{ height: 32 }}>{p.paused ? 'Resume' : 'Pause'}</button></form>
                    <ConfirmDelete action={deleteMonitorProject.bind(null, p.id)} what={`connected project “${p.name}” and its monitor history`} /></span></div>
                  {p.keys.filter((k) => !k.revoked_at).map((k) => <div key={k.id} className="mut" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>Key {k.prefix}… · created {when(k.created_at)}</span><form action={revokeKey.bind(null, k.id)}><button className="pb" style={{ height: 28, color: 'var(--no)' }}>Revoke</button></form></div>)}
                </div>))}
              {projects.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No projects yet.</div>}
            </div></div>
          <div style={{ display: 'grid', gap: 16 }}>
            <form action={registerProject} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Connect a project manually</h3><p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>Step 1: register it here. Step 2: create its API key below. Step 3: download the injection file and add it to that project.</p>
              <label className="mono mut" htmlFor="pn">Name</label><input id="pn" name="name" required minLength={2} maxLength={80} />
              {fixedCompany !== undefined ? <input type="hidden" name="company_id" value={fixedCompany ?? 'hq'} /> : <><label className="mono mut" htmlFor="pc">Company</label><select id="pc" name="company_id" required><option value="hq">ADITH HQ (general)</option>{(a?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></>}<input type="hidden" name="back" value={base} />
              <label className="mono mut" htmlFor="pk">Type</label><select id="pk" name="kind"><option value="website">Website</option><option value="app">App</option><option value="api">API</option></select>
              <label className="mono mut" htmlFor="pu">Website address to check (optional)</label><input id="pu" name="url" type="url" inputMode="url" placeholder="https://example.com" maxLength={500} />
              <label className="mono mut" htmlFor="pw">Page must contain (optional)</label><input id="pw" name="keyword" maxLength={80} placeholder="A word that is always on the page" />
              <label className="mono mut" htmlFor="pi">Check or expect a signal every (minutes)</label><input id="pi" name="interval" type="number" min={1} max={60} defaultValue={5} />
              <button className="pb pri" type="submit">Register</button></form>

            {base === '/hq/monitor' && a?.isHq && (
            <div className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Telegram alerts</h3>
              {telegram ? <>
                <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>Connected{telegram.bot_name ? ` to “${telegram.bot_name}”` : ''} (token {telegram.token_hint}) for chat {telegram.telegram_chat_id}. You get a Telegram message when a site goes down (two failed checks in a row) and when it recovers.</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <form action={testTelegram}><button className="pb" style={{ height: 36 }}>Send test message</button></form>
                  <form action={deleteTelegram}><button className="pb" style={{ height: 36, color: 'var(--no)' }}>Disconnect</button></form>
                </div>
                <p className="mut" style={{ fontSize: 12, lineHeight: 1.6, margin: 0 }}>To change the bot or chat, connect again below — it replaces this one.</p>
              </> : <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>Same bot connection as the Dex console: paste the bot token from BotFather and your numeric Telegram ID, press Start on the bot, then connect. A test message is sent before anything is saved. The token is stored encrypted and never shown again.</p>}
              <form action={saveTelegram} style={{ display: 'grid', gap: 10 }}>
                <label className="mono mut" htmlFor="tb">Bot name (optional)</label><input id="tb" name="bot_name" maxLength={80} placeholder="dex by adith" />
                <label className="mono mut" htmlFor="tt">Bot token from BotFather</label><input id="tt" name="bot_token" type="password" required autoComplete="off" placeholder="123456789:AA…" />
                <label className="mono mut" htmlFor="tc">Your numeric Telegram ID</label><input id="tc" name="telegram_chat_id" required inputMode="numeric" placeholder="Your Telegram user ID" />
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" name="alert_down" defaultChecked={telegram?.alert_down !== false} /> Alert when a site goes down</label>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" name="alert_recovery" defaultChecked={telegram?.alert_recovery !== false} /> Alert when it recovers</label>
                <button className="pb pri" type="submit">{telegram ? 'Reconnect Telegram' : 'Connect Telegram'}</button>
              </form>
            </div>)}
            <div className="gl cd"><h3 style={{ fontSize: 19, marginBottom: 12 }}>API key and injection file</h3><NewKeyForm projects={projects.map((p) => ({ id: p.id, name: p.name, company: p.company }))} />
              <p className="mut" style={{ fontSize: 12, lineHeight: 1.6, margin: '12px 0 0' }}>Events: heartbeat, error (add fatal: true for a critical incident), latency. Error text is cleaned of emails, tokens and numbers before it is stored. For the dashboard a project can also send revenue (amount_kobo, refund, new_subscriber, churned), visitor (visits, unique, page, source), signup (count, paying), security (kind, count) and infra (database, storage and bandwidth sizes, jobs, dependencies). Amounts and counts only: never customer names, emails or card details. Add an id to an event and a retry is counted once. Money is in kobo (naira times 100). Deploy the receiver again after this update with <code>npx supabase functions deploy monitor-ingest --no-verify-jwt</code>.</p></div>
          </div>
        </div>)}
    </>
  );
}
