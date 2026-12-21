// Read-only GitHub access for the project cards and the HQ engineering page.
// Safety: only a validated "owner/name" is ever put into a request, and every request goes to api.github.com.
// An optional GITHUB_TOKEN (server only, fine-grained, read-only) lets the app see private repositories and avoids the low anonymous limit.

const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

// Accepts "owner/name" or a github.com address and returns "owner/name", or null if it is not a valid repository.
export function parseRepo(input: string): string | null {
  let v = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const m = /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)$/i.exec(v);
  if (m) v = m[1];
  return REPO.test(v) ? v : null;
}

export type RepoInfo = { full_name: string; description: string | null; html_url: string; private: boolean; stars: number; forks: number; open_issues: number; pushed_at: string | null; default_branch: string };
export type Commit = { sha: string; message: string; author: string; date: string | null; url: string };
export type Pull = { number: number; title: string; author: string; url: string; draft: boolean; updated_at: string };
export type Failure = 'not_found' | 'rate_limit' | 'unauthorized' | 'error';

const headers = (): HeadersInit => ({
  Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'adith-workspace',
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
});
const safeUrl = (u: unknown) => (typeof u === 'string' && u.startsWith('https://github.com/') ? u : '#');
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

async function get(path: string, force = false): Promise<{ ok: true; data: unknown } | { ok: false; reason: Failure }> {
  try {
    const res = await fetch(`https://api.github.com${path}`, { headers: headers(), ...(force ? { cache: 'no-store' as const } : { next: { revalidate: 300 } }), signal: AbortSignal.timeout(8000) });
    if (res.ok) return { ok: true, data: await res.json() };
    if (res.status === 404) return { ok: false, reason: 'not_found' };
    if (res.status === 401) return { ok: false, reason: 'unauthorized' };
    if (res.status === 403 || res.status === 429) return { ok: false, reason: 'rate_limit' };
    return { ok: false, reason: 'error' };
  } catch { return { ok: false, reason: 'error' }; }
}

const toInfo = (d: Record<string, unknown>): RepoInfo => ({
  full_name: str(d.full_name), description: typeof d.description === 'string' ? d.description.slice(0, 300) : null, html_url: safeUrl(d.html_url),
  private: d.private === true, stars: Number(d.stargazers_count) || 0, forks: Number(d.forks_count) || 0, open_issues: Number(d.open_issues_count) || 0,
  pushed_at: typeof d.pushed_at === 'string' ? d.pushed_at : null, default_branch: str(d.default_branch, 100),
});

export async function repoSummary(repo: string): Promise<{ ok: true; repo: RepoInfo } | { ok: false; reason: Failure }> {
  if (!REPO.test(repo)) return { ok: false, reason: 'not_found' };
  const r = await get(`/repos/${repo}`);
  return r.ok ? { ok: true, repo: toInfo(r.data as Record<string, unknown>) } : r;
}

export async function repoSnapshot(repo: string): Promise<{ ok: true; repo: RepoInfo; commits: Commit[]; pulls: Pull[]; commitsOk: boolean; pullsOk: boolean } | { ok: false; reason: Failure }> {
  if (!REPO.test(repo)) return { ok: false, reason: 'not_found' };
  const [info, commits, pulls] = await Promise.all([get(`/repos/${repo}`), get(`/repos/${repo}/commits?per_page=5`), get(`/repos/${repo}/pulls?state=open&per_page=5`)]);
  if (!info.ok) return info;
  const arr = (r: typeof commits) => (r.ok && Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : []);
  return {
    ok: true, repo: toInfo(info.data as Record<string, unknown>), commitsOk: commits.ok, pullsOk: pulls.ok,
    commits: arr(commits).map((c) => {
      const commit = (c.commit ?? {}) as { message?: string; author?: { name?: string; date?: string } };
      return { sha: str(c.sha, 40).slice(0, 7), message: str(commit.message).split('\n')[0].slice(0, 120), author: str(commit.author?.name, 60) || 'Unknown', date: commit.author?.date ?? null, url: safeUrl(c.html_url) };
    }),
    pulls: arr(pulls).map((p) => ({ number: Number(p.number) || 0, title: str(p.title, 140), author: str((p.user as { login?: string } | null)?.login, 60), url: safeUrl(p.html_url), draft: p.draft === true, updated_at: str(p.updated_at, 40) })),
  };
}

export type DevStatus =
  | { ok: true; repo: RepoInfo; pulls: Pull[]; ci: 'passing' | 'failing' | 'running' | 'none'; deploy: { env: string; state: string; at: string | null } | null; activity: number[] }
  | { ok: false; reason: Failure };

// Everything the Developer centre shows for one repository. Anything GitHub does not report comes back empty, never guessed.
export async function repoDevStatus(repo: string): Promise<DevStatus> {
  if (!REPO.test(repo)) return { ok: false, reason: 'not_found' };
  const info = await get(`/repos/${repo}`);
  if (!info.ok) return info;
  const r = toInfo(info.data as Record<string, unknown>);
  const branch = encodeURIComponent(r.default_branch || 'main');
  const [pulls, runs, deps, stats] = await Promise.all([
    get(`/repos/${repo}/pulls?state=open&per_page=30`), get(`/repos/${repo}/actions/runs?branch=${branch}&per_page=1`),
    get(`/repos/${repo}/deployments?per_page=1`), get(`/repos/${repo}/stats/commit_activity`),
  ]);
  const arr = (x: typeof pulls) => (x.ok && Array.isArray(x.data) ? (x.data as Record<string, unknown>[]) : []);
  let ci: 'passing' | 'failing' | 'running' | 'none' = 'none';
  const run = runs.ok ? ((runs.data as { workflow_runs?: Record<string, unknown>[] }).workflow_runs ?? [])[0] : undefined;
  if (run) ci = run.status !== 'completed' ? 'running' : run.conclusion === 'success' ? 'passing' : ['failure', 'timed_out', 'startup_failure'].includes(String(run.conclusion)) ? 'failing' : 'none';
  let deploy: { env: string; state: string; at: string | null } | null = null;
  const d = arr(deps)[0];
  if (d && typeof d.id === 'number') {
    const st = await get(`/repos/${repo}/deployments/${d.id}/statuses?per_page=1`);
    deploy = { env: str(d.environment, 40) || 'production', state: str(arr(st)[0]?.state, 20) || 'pending', at: typeof d.created_at === 'string' ? d.created_at : null };
  }
  // daily commit counts, oldest first, up to today (GitHub answers with an empty list while it is still preparing the numbers)
  const weeks = arr(stats) as unknown as { days?: number[] }[];
  const flat = weeks.flatMap((w) => (Array.isArray(w.days) ? w.days.map((n) => Number(n) || 0) : []));
  const activity = weeks.length ? flat.slice(0, (weeks.length - 1) * 7 + new Date().getUTCDay() + 1) : [];
  return {
    ok: true, repo: r, ci, deploy, activity,
    pulls: arr(pulls).map((p) => ({ number: Number(p.number) || 0, title: str(p.title, 140), author: str((p.user as { login?: string } | null)?.login, 60), url: safeUrl(p.html_url), draft: p.draft === true, updated_at: str(p.updated_at, 40) })),
  };
}

// ---------- ADITH HQ organisation (Batch G) ----------
// The one GitHub organisation connected to this workspace. Fixed in code so
// no setting can point the HQ page at somebody else's organisation.
export const GITHUB_ORG = 'adith-hq';
export const githubTokenSet = () => !!process.env.GITHUB_TOKEN;

export type OrgRepo = RepoInfo & {
  name: string; language: string | null; updated_at: string | null;
  archived: boolean; fork: boolean; last_commit: Commit | null;
};
export type OrgResult =
  | { ok: true; org: { login: string; name: string; description: string | null; html_url: string; public_repos: number };
      repos: OrgRepo[]; token_set: boolean; fetched_at: string }
  | { ok: false; reason: Failure; token_set: boolean };

// Every repository in the ADITH HQ organisation that the server can read.
// Without GITHUB_TOKEN that is the public repositories only (and GitHub's low
// anonymous limit applies); with a read-only token it includes private ones.
// Cached 5 minutes; `force` is the page's Refresh button. Last-commit detail
// is fetched for at most 20 repositories so one page load stays rate-safe.
export async function orgRepos(force = false): Promise<OrgResult> {
  const token_set = githubTokenSet();
  const [org, list] = await Promise.all([
    get(`/orgs/${GITHUB_ORG}`, force),
    get(`/orgs/${GITHUB_ORG}/repos?per_page=100&type=all&sort=pushed&direction=desc`, force),
  ]);
  if (!list.ok) return { ok: false, reason: list.reason, token_set };
  const rows = (Array.isArray(list.data) ? list.data : []) as Record<string, unknown>[];
  const repos: OrgRepo[] = rows.map((d) => ({
    ...toInfo(d),
    name: str(d.name, 100),
    language: typeof d.language === 'string' ? d.language.slice(0, 40) : null,
    updated_at: typeof d.updated_at === 'string' ? d.updated_at : null,
    archived: d.archived === true, fork: d.fork === true, last_commit: null,
  })).filter((r) => REPO.test(r.full_name));
  await Promise.all(repos.slice(0, 20).map(async (r) => {
    const c = await get(`/repos/${r.full_name}/commits?per_page=1`, force);
    const first = c.ok && Array.isArray(c.data) ? (c.data[0] as Record<string, unknown> | undefined) : undefined;
    if (!first) return;
    const commit = (first.commit ?? {}) as { message?: string; author?: { name?: string; date?: string } };
    r.last_commit = {
      sha: str(first.sha, 40).slice(0, 7), message: str(commit.message).split('\n')[0].slice(0, 120),
      author: str(commit.author?.name, 60) || 'Unknown', date: commit.author?.date ?? null, url: safeUrl(first.html_url),
    };
  }));
  const o = (org.ok ? org.data : {}) as Record<string, unknown>;
  return {
    ok: true, token_set, fetched_at: new Date().toISOString(), repos,
    org: {
      login: str(o.login, 60) || GITHUB_ORG, name: str(o.name, 100) || 'ADITH',
      description: typeof o.description === 'string' ? o.description.slice(0, 300) : null,
      html_url: safeUrl(o.html_url) === '#' ? `https://github.com/${GITHUB_ORG}` : safeUrl(o.html_url),
      public_repos: Number(o.public_repos) || repos.filter((r) => !r.private).length,
    },
  };
}
