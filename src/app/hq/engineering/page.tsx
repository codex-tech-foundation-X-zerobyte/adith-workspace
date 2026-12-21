import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { repoDevStatus } from '@/lib/github';
import { when } from '@/lib/names';
import { PageHead, StatRow } from '@/components/ws/Bits';

const CI: Record<string, { t: string; c: string }> = { passing: { t: 'Passing', c: 'var(--cb)' }, failing: { t: 'Failing', c: 'var(--no)' }, running: { t: 'Running', c: 'var(--ac)' }, none: { t: 'No runs', c: 'var(--mut)' } };
const DEP: Record<string, { t: string; c: string; w: number }> = { success: { t: 'Live', c: 'var(--cb)', w: 100 }, in_progress: { t: 'Deploying', c: 'var(--ac)', w: 60 }, queued: { t: 'Queued', c: 'var(--ac)', w: 25 }, pending: { t: 'Pending', c: 'var(--ac)', w: 25 }, failure: { t: 'Failed', c: 'var(--no)', w: 100 }, error: { t: 'Failed', c: 'var(--no)', w: 100 }, inactive: { t: 'Replaced', c: 'var(--mut)', w: 100 } };
const COLS = 24, CELLS = 96;

// Developer centre (design view 12): repositories linked to projects, with CI, open pull requests, deployments and commit activity, all read from GitHub.
export default async function DeveloperCentre() {
  const { data } = await (await createClient()).from('projects').select('id, name, github_repo, companies(slug, name, accent)').eq('scope', 'general').is('deleted_at', null).not('github_repo', 'is', null).order('name').limit(12);
  const rows = data ?? [];
  const co = (c: unknown) => (Array.isArray(c) ? c[0] : c) as { slug: string; name: string; accent: string } | undefined;
  const res = await Promise.all(rows.map((r) => repoDevStatus(r.github_repo as string)));
  const ok = res.flatMap((g, i) => (g.ok ? [{ g, r: rows[i], c: co(rows[i].companies) }] : []));
  const limited = res.some((g) => !g.ok && g.reason === 'rate_limit');
  const prs = ok.flatMap(({ g, r, c }) => g.pulls.map((p) => ({ ...p, repo: r.github_repo as string, accent: c?.accent ?? 'var(--ac)' }))).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const week = Date.now() - 7 * 86400000;
  const deps = ok.filter(({ g }) => g.deploy);
  const grid = Array<number>(CELLS).fill(0);
  for (const { g } of ok) { const a = g.activity.slice(-CELLS); a.forEach((n, i) => { grid[CELLS - a.length + i] += n; }); }
  const peak = Math.max(1, ...grid);
  return (
    <>
      <PageHead title="Developer centre" sub="Repositories, pull requests and deployments for the group." />
      <StatRow stats={[
        { label: 'Repositories', value: rows.length },
        { label: 'Open pull requests', value: prs.length },
        { label: 'CI passing', value: ok.length ? `${ok.filter(({ g }) => g.ci === 'passing').length} of ${ok.length}` : '–', color: ok.some(({ g }) => g.ci === 'failing') ? 'var(--no)' : undefined },
        { label: 'Pushed this week', value: ok.filter(({ g }) => g.repo.pushed_at && new Date(g.repo.pushed_at).getTime() > week).length },
      ]} />
      {limited && <p className="mut" style={{ margin: '0 8px', fontSize: 13 }}>GitHub is limiting requests, so some repositories are missing. Add a read-only GITHUB_TOKEN to the website settings to lift the limit.</p>}
      {rows.length === 0 && <div className="gl cd stg mut">No repositories are linked yet. Link one from a project page and it shows up here.</div>}
      {rows.length > 0 && (
        <>
          <div className="g2 stg" style={{ alignItems: 'start' }}>
            <div className="gl" style={{ padding: '6px 0', overflow: 'hidden', overflowX: 'auto' }}>
              <div className="tr mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: '2fr 1fr 1.2fr 1fr', minWidth: 560 }}><span>Repository</span><span className="hm">Company</span><span className="hm">Last commit</span><span>CI</span></div>
              {rows.map((r, i) => { const g = res[i], c = co(r.companies); return (
                <div key={r.id} className="tr" style={{ gridTemplateColumns: '2fr 1fr 1.2fr 1fr', minWidth: 560 }}>
                  <span style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}><i className="dot" style={{ background: c?.accent ?? 'var(--ac)' }} />
                    {g.ok ? <a href={g.repo.html_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.github_repo}</a> : <span>{r.github_repo}</span>}</span>
                  <span className="hm">{c ? <Link href={`/c/${c.slug}/projects/${r.id}`} className="chip" style={{ color: c.accent, textDecoration: 'none' }}>{c.name}</Link> : ''}</span>
                  <span className="hm mut">{g.ok ? (g.repo.pushed_at ? when(g.repo.pushed_at) : '') : g.reason === 'not_found' ? 'Not found or private' : g.reason === 'rate_limit' ? 'Rate limited' : 'Unavailable'}</span>
                  <span style={{ color: g.ok ? CI[g.ci].c : 'var(--mut)' }}>{g.ok ? `● ${CI[g.ci].t}` : '–'}</span>
                </div>); })}
            </div>
            <div className="gl cd">
              <h3 style={{ fontSize: 19 }}>Pull requests</h3>
              <div style={{ display: 'grid', gap: 4, marginTop: 14 }}>
                {prs.slice(0, 8).map((p) => (
                  <a key={p.repo + p.number} href={p.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '11px 0', borderTop: '1px solid var(--gb)', fontSize: 14, color: 'inherit', textDecoration: 'none' }}>
                    <span style={{ flex: 1, minWidth: 0 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</div><div className="mut" style={{ fontSize: 12 }}>{p.repo} #{p.number}</div></span>
                    <span className="chip" style={{ color: p.draft ? 'var(--mut)' : p.accent }}>{p.draft ? 'Draft' : 'Open'}</span>
                  </a>))}
                {prs.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No open pull requests.</div>}
              </div>
            </div>
          </div>
          <div className="g2 stg" style={{ alignItems: 'start' }}>
            <div className="gl cd">
              <h3 style={{ fontSize: 19 }}>Deployments</h3>
              <div style={{ display: 'grid', gap: 22, marginTop: 20 }}>
                {deps.map(({ g, r }) => { if (!g.deploy) return null; const d = DEP[g.deploy.state] ?? DEP.pending; return (
                  <div key={r.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}><span>{r.name} · {g.deploy.env}</span><span style={{ color: d.c }}>{d.t}{g.deploy.at ? <span className="mut"> · {when(g.deploy.at)}</span> : null}</span></div>
                    <div className="trk"><div className="bar" style={{ width: `${d.w}%`, background: d.c, height: '100%', borderRadius: 9999 }} /></div>
                  </div>); })}
                {deps.length === 0 && <div className="mut" style={{ fontSize: 14 }}>GitHub has no deployments recorded for these repositories. Ones that deploy through GitHub or Vercel appear here.</div>}
              </div>
            </div>
            <div className="gl cd">
              <h3 style={{ fontSize: 19 }}>Commit activity</h3>
              <div className="mut" style={{ fontSize: 12, marginTop: 4 }}>Last {CELLS} days across all linked repositories, oldest first.</div>
              <div role="img" aria-label="Commit activity for the last 96 days" style={{ display: 'grid', gridTemplateColumns: `repeat(${COLS}, 1fr)`, gap: 4, marginTop: 16 }}>
                {grid.map((n, i) => <i key={i} title={`${n} commit${n === 1 ? '' : 's'}`} style={{ aspectRatio: '1', borderRadius: 3, background: n ? `color-mix(in srgb, var(--ac) ${20 + Math.round((n / peak) * 80)}%, transparent)` : 'var(--tx)' }} />)}
              </div>
            </div>
          </div>
        </>)}
    </>
  );
}
