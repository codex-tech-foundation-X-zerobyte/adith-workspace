import { parseRepo, repoSnapshot, repoSummary } from '/home/claude/adith/src/lib/github.ts';
console.log('parse owner/name      ->', parseRepo('vercel/next.js'));
console.log('parse url             ->', parseRepo('https://github.com/vercel/next.js.git'));
console.log('parse bad (path trick)->', parseRepo('../../etc/passwd'), parseRepo('a/b/c'), parseRepo('https://evil.com/vercel/next.js'));
const s = await repoSnapshot('vercel/next.js');
if (s.ok) console.log('snapshot ok:', s.repo.full_name, '| stars', s.repo.stars, '| commits', s.commits.length, '| pulls', s.pulls.length, '|', s.commits[0]?.sha, s.commits[0]?.message.slice(0, 50));
else console.log('snapshot failed:', s.reason);
const n = await repoSummary('adith-nonexistent-org/definitely-not-a-repo');
console.log('missing repo ->', n.ok ? 'ok?!' : n.reason);
