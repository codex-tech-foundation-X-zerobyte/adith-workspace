import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import { GITHUB_ORG, orgRepos, type OrgRepo } from '@/lib/github';
import { when } from '@/lib/names';
import { PageHead, StatRow } from '@/components/ws/Bits';
import { assignOrgRepo, unassignOrgRepo } from './actions';

// ADITH HQ on GitHub (Samuel, Batch G): the adith-hq organisation connected
// into the workspace. HQ/founders only — the /hq layout refuses workers and
// clients before this page renders. Repositories are read live from GitHub
// (cached 5 minutes); assigning one to a company writes the same connection
// that company's Repositories department tool reads. A read-only co-founder
// sees assignments but cannot change another company's (checked here and
// enforced by the database guard from 0055).
const FAIL: Record<string, string> = {
  not_found: `GitHub could not find the ${GITHUB_ORG} organisation, or the server token cannot see it. Check the organisation name on GitHub, and that the token was approved for the organisation.`,
  rate_limit: 'GitHub is limiting requests right now, so the repository list could not load. Wait a few minutes and refresh. Adding the read-only GITHUB_TOKEN raises the limit a lot.',
  unauthorized: 'The server GITHUB_TOKEN was refused by GitHub — it has probably expired or been revoked. Replace it in the Vercel project settings (Environment Variables), never in chat or in this workspace.',
  error: 'GitHub did not answer, so the repository list could not load. Refresh in a moment.',
};

type Conn = { id: string; company_id: string | null; repo: string };

export default async function GithubOrgPage({ searchParams }: {
  searchParams: Promise<{ q?: string; vis?: string; refresh?: string; saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const a = await getAccess();
  const supabase = await createClient();
  const [org, { data: conns }] = await Promise.all([
    orgRepos(sp.refresh === '1'),
    supabase.from('github_repositories').select('id, company_id, repo').ilike('repo', `${GITHUB_ORG}/%`),
  ]);
  const connections = (conns ?? []) as Conn[];
  const byRepo = new Map<string, Conn[]>();
  for (const c of connections) byRepo.set(c.repo.toLowerCase(), [...(byRepo.get(c.repo.toLowerCase()) ?? []), c]);
  const companyName = (id: string | null) => id ? a?.companies.find((c) => c.id === id)?.name ?? 'A company' : 'ADITH HQ';
  const canWrite = (id: string | null) => !id || !!a?.writeIds.has(id);
  const writable = (a?.companies ?? []).filter((c) => a?.writeIds.has(c.id));

  const q = (sp.q ?? '').trim().toLowerCase();
  const vis = sp.vis === 'public' || sp.vis === 'private' ? sp.vis : 'all';
  const all: OrgRepo[] = org.ok ? org.repos : [];
  const repos = all.filter((r) =>
    (vis === 'all' || (vis === 'private') === r.private) &&
    (!q || `${r.full_name} ${r.description ?? ''} ${r.language ?? ''}`.toLowerCase().includes(q)));
  const assigned = new Set(connections.map((c) => c.repo.toLowerCase())).size;

  return (
    <>
      <PageHead title="GitHub organisation"
        sub={`Every repository in the ADITH HQ organisation (${GITHUB_ORG}) on GitHub, in one place. Assign a repository to a company and it appears in that company\u2019s Repositories tool.`}
        right={<span style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link className="pb" href="/hq/github?refresh=1">Refresh from GitHub</Link>
          <a className="pb pri" href={`https://github.com/${GITHUB_ORG}`} target="_blank" rel="noopener noreferrer">Open on GitHub</a>
        </span>} />
      {sp.saved && <p role="status" style={{ color: 'var(--cb)', margin: '0 8px 14px', fontSize: 14 }}>{sp.saved}</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px 14px', fontSize: 14 }}>{sp.error}</p>}

      <div className="gl cd stg" style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="chip" style={{ color: org.ok ? 'var(--cb)' : 'var(--no)' }}>
            {org.ok ? 'Connected' : 'Not connected'}
          </span>
          <b style={{ fontSize: 17 }}>{org.ok ? `${org.org.name} (${org.org.login})` : `ADITH HQ (${GITHUB_ORG})`}</b>
          {org.ok && <span className="mut" style={{ fontSize: 12 }}>Checked {when(org.fetched_at)} · refreshes every few minutes</span>}
        </div>
        {org.ok && org.org.description && <p className="mut" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{org.org.description}</p>}
        {!org.ok && <p className="mut" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{FAIL[org.reason]}</p>}
        {org.ok && !org.token_set && (
          <p className="mut" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
            Showing public repositories only: no server token is set yet, so private organisation repositories
            stay hidden and GitHub limits how often this page can refresh. To finish the connection, Samuel adds a
            fine-grained read-only token for the {GITHUB_ORG} organisation (repository Metadata, Contents, Issues and
            Pull requests: read) as <code>GITHUB_TOKEN</code> in the Vercel project settings, then redeploys.
            The token never goes in chat or in this workspace.
          </p>)}
        {org.ok && org.token_set && (
          <p className="mut" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
            Server token set: private repositories the token can read are included.
          </p>)}
      </div>

      {org.ok && (
        <StatRow stats={[
          { label: 'Repositories', value: all.length, note: org.token_set ? 'Public and private' : 'Public only for now' },
          { label: 'Private', value: all.filter((r) => r.private).length },
          { label: 'Open issues and pull requests', value: all.reduce((n, r) => n + r.open_issues, 0) },
          { label: 'Assigned to a company or HQ', value: assigned },
        ]} />)}

      {org.ok && (
        <form method="get" className="gl cd stg" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 10, alignItems: 'end' }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>Search repositories
            <input name="q" defaultValue={sp.q ?? ''} placeholder="Name, description or language" aria-label="Search repositories" />
          </label>
          <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>Visibility
            <select name="vis" defaultValue={vis} aria-label="Visibility" style={{ width: '100%' }}>
              <option value="all">Public and private</option>
              <option value="public">Public only</option>
              <option value="private">Private only</option>
            </select>
          </label>
          <span style={{ display: 'flex', gap: 10 }}>
            <button className="pb pri" type="submit">Search</button>
            {(q || vis !== 'all') && <Link className="pb" href="/hq/github">Clear</Link>}
          </span>
        </form>)}

      {org.ok && repos.length === 0 && (
        <div className="gl cd stg mut" style={{ fontSize: 14, lineHeight: 1.6 }}>
          {all.length === 0
            ? `The ${GITHUB_ORG} organisation has no repositories the server can read yet. Create one on GitHub, or add the read-only token above if the repositories are private.`
            : 'No repositories match that search. Clear it to see the full list.'}
        </div>)}

      <div className="stg" style={{ display: 'grid', gap: 14 }}>
        {repos.map((r) => {
          const mine = byRepo.get(r.full_name.toLowerCase()) ?? [];
          return (
            <div key={r.full_name} className="gl cd" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <a href={r.html_url} target="_blank" rel="noopener noreferrer"
                  style={{ fontWeight: 500, fontSize: 17, flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>{r.full_name}</a>
                <span className="chip">{r.private ? 'Private' : 'Public'}</span>
                {r.archived && <span className="chip">Archived</span>}
                {r.fork && <span className="chip">Fork</span>}
                {r.language && <span className="chip">{r.language}</span>}
              </div>
              {r.description && <p className="mut" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{r.description}</p>}
              <p className="mut" style={{ margin: 0, fontSize: 13, lineHeight: 1.7 }}>
                Default branch <code>{r.default_branch || 'main'}</code>
                {' · '}{r.open_issues.toLocaleString('en')} open issues and pull requests
                {' · '}{r.stars.toLocaleString('en')} stars · {r.forks.toLocaleString('en')} forks
                {r.pushed_at ? <> · last push {when(r.pushed_at)}</> : null}
                {r.updated_at ? <> · updated {when(r.updated_at)}</> : null}
              </p>
              {r.last_commit && (
                <p className="mut" style={{ margin: 0, fontSize: 13, overflowWrap: 'anywhere' }}>
                  Last commit <a href={r.last_commit.url} target="_blank" rel="noopener noreferrer"><code>{r.last_commit.sha}</code> {r.last_commit.message}</a>
                  {' '}by {r.last_commit.author}{r.last_commit.date ? <> · {when(r.last_commit.date)}</> : null}
                </p>)}
              <p style={{ margin: 0, fontSize: 13, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                <a href={`${r.html_url}/issues`} target="_blank" rel="noopener noreferrer">Issues</a>
                <a href={`${r.html_url}/pulls`} target="_blank" rel="noopener noreferrer">Pull requests</a>
                <a href={`${r.html_url}/commits/${encodeURIComponent(r.default_branch || 'main')}`} target="_blank" rel="noopener noreferrer">Commits</a>
              </p>
              <div style={{ borderTop: '1px solid var(--gb)', paddingTop: 12, display: 'grid', gap: 10 }}>
                {mine.length > 0 ? (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="mut" style={{ fontSize: 13 }}>Connected to</span>
                    {mine.map((c) => (
                      <span key={c.id} className="chip" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                        {companyName(c.company_id)}
                        {canWrite(c.company_id) && (
                          <form action={unassignOrgRepo.bind(null, c.id)} style={{ display: 'inline' }}>
                            <button type="submit" aria-label={`Remove ${r.full_name} from ${companyName(c.company_id)}`}
                              style={{ background: 'none', border: 0, padding: 0, color: 'var(--no)', cursor: 'pointer', fontSize: 12 }}>Remove</button>
                          </form>)}
                      </span>))}
                  </div>
                ) : <span className="mut" style={{ fontSize: 13 }}>Not assigned to any company yet.</span>}
                <form action={assignOrgRepo} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input type="hidden" name="repo" value={r.full_name} />
                  <input type="hidden" name="branch" value={r.default_branch || 'main'} />
                  <select name="company_id" aria-label={`Assign ${r.full_name} to`} style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <option value="">ADITH HQ</option>
                    {writable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button className="pb" type="submit">Assign repository</button>
                </form>
                {(a?.companies ?? []).some((c) => !a?.writeIds.has(c.id)) && (
                  <span className="mut" style={{ fontSize: 12 }}>
                    Companies you are read-only in are not listed: only their own owner can change their repository connections.
                  </span>)}
              </div>
            </div>);
        })}
      </div>

      <p className="mut" style={{ margin: '4px 8px', fontSize: 13, lineHeight: 1.6 }}>
        Workers see only their own company’s connected repositories in their Repositories tool; clients never see this page.
        Company repositories outside the organisation keep working from <Link href="/hq/settings">Settings</Link>, and project
        repositories, pull requests and CI stay in the <Link href="/hq/engineering">Developer centre</Link>.
      </p>
    </>
  );
}
