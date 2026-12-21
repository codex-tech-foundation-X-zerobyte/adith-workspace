import { repoSnapshot } from '@/lib/github';
import { when } from '@/lib/names';

const NOTE = {
  not_found: 'GitHub could not find this repository. If it is private, the server needs a GITHUB_TOKEN that can read it.',
  rate_limit: 'GitHub is limiting requests right now. Try again in a few minutes, or add a GITHUB_TOKEN to raise the limit.',
  unauthorized: 'The server GITHUB_TOKEN was refused by GitHub. It may have expired; replace it in the website settings (never paste it here).',
  error: 'GitHub did not answer. Try again in a moment.',
};

// Shows a linked repository: summary numbers, the last 5 commits and the open pull requests.
export default async function GithubCard({ repo }: { repo: string }) {
  const s = await repoSnapshot(repo);
  if (!s.ok) return <div className="card" role="status" style={{ marginTop: 12 }}><b style={{ fontWeight: 500 }}>{repo}</b><p className="mut" style={{ margin: '8px 0 0' }}>{NOTE[s.reason]}</p></div>;
  const r = s.repo;
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <a href={r.html_url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 500, fontSize: 18 }}>{r.full_name}</a>
        <span className="tag">{r.private ? 'Private' : 'Public'}</span>
      </div>
      {r.description && <p className="mut" style={{ margin: '8px 0 0' }}>{r.description}</p>}
      <p className="mut" style={{ fontSize: 13, margin: '12px 0 0' }}>
        {r.stars.toLocaleString('en')} stars &middot; {r.forks.toLocaleString('en')} forks &middot; {r.open_issues.toLocaleString('en')} open issues and pull requests{r.pushed_at ? <> &middot; last push {when(r.pushed_at)}</> : null}
      </p>
      <h3 style={{ fontSize: 16, margin: '22px 0 4px' }}>Open pull requests</h3>
      {!s.pullsOk ? <p className="mut" style={{ margin: 0, fontSize: 14 }}>Could not load pull requests right now (GitHub may be limiting requests).</p> : s.pulls.length === 0 ? <p className="mut" style={{ margin: 0, fontSize: 14 }}>None open.</p> : s.pulls.map((p) => (
        <div key={p.number} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderTop: '1px solid var(--bd)', fontSize: 14 }}>
          <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>#{p.number} {p.title}{p.draft ? ' (draft)' : ''}</a>
          <span className="mut" style={{ whiteSpace: 'nowrap' }}>{p.author}</span>
        </div>))}
      <h3 style={{ fontSize: 16, margin: '22px 0 4px' }}>Latest commits</h3>
      {!s.commitsOk ? <p className="mut" style={{ margin: 0, fontSize: 14 }}>Could not load commits right now (GitHub may be limiting requests). A GITHUB_TOKEN raises the limit.</p> : s.commits.length === 0 ? <p className="mut" style={{ margin: 0, fontSize: 14 }}>No commits to show.</p> : s.commits.map((c) => (
        <div key={c.sha} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderTop: '1px solid var(--bd)', fontSize: 14 }}>
          <a href={c.url} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}><code>{c.sha}</code> {c.message}</a>
          <span className="mut" style={{ whiteSpace: 'nowrap' }}>{c.author}</span>
        </div>))}
      <p className="mut" style={{ fontSize: 12, margin: '16px 0 0' }}>Updated every few minutes from GitHub.</p>
    </div>
  );
}
