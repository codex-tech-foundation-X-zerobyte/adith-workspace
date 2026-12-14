'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getAdminData, adminReviewProof, adminMarkWinSent, adminAddPrizes, type AdminData,
} from '@/app/(site)/giveaway/actions';

// Professional giveaway admin dashboard (Samuel, 14 Dec 2026): sidebar sections,
// stat cards and tables instead of sentence-style cards. All data comes from the
// password-checked server actions; prize codes/proof images stay service-role only.

type Section = 'overview' | 'waitlist' | 'winners' | 'proofs' | 'prizes' | 'help';

const SECTIONS: [Section, string][] = [
  ['overview', 'Overview'], ['waitlist', 'Waitlist'], ['winners', 'Winners'],
  ['proofs', 'Proof approvals'], ['prizes', 'Prize pool'], ['help', 'Settings & help'],
];

const fmtDate = (iso: string) => new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
const TASK_LABELS: Record<string, string> = {
  ig: 'Instagram follow', tiktok: 'TikTok follow', whatsapp: 'WhatsApp Channel join',
  x: 'X follow', share: 'Share the flyer', 'daily-share': 'Daily share',
};
const taskLabel = (id: string) => TASK_LABELS[id] ?? id;

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'no' | 'dim'; children: React.ReactNode }) {
  return <span className={`ga-badge ga-badge-${tone}`}>{children}</span>;
}
const statusBadge = (s: string) =>
  s === 'sent' || s === 'approved' ? <Badge tone="ok">{s}</Badge>
  : s === 'rejected' ? <Badge tone="no">{s}</Badge>
  : <Badge tone="warn">{s}</Badge>;

export default function GiveawayAdmin() {
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState('');
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(false);
  const [section, setSection] = useState<Section>('overview');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [search, setSearch] = useState('');
  const [winFilter, setWinFilter] = useState<'all' | 'pending' | 'sent'>('all');
  const [prizeText, setPrizeText] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);

  const adminPw = () => sessionStorage.getItem('adith-admin-pw') || '';
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setData(await getAdminData(adminPw())); } catch { setData(null); }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (sessionStorage.getItem('adith-admin') === '1') { setAuthed(true); refresh(); }
  }, [refresh]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const d = await getAdminData(pw).catch(() => null);
    setLoading(false);
    if (d?.ok) {
      sessionStorage.setItem('adith-admin', '1'); sessionStorage.setItem('adith-admin-pw', pw);
      setAuthed(true); setData(d); setMsg('');
    } else setMsg('Wrong password. Check it and try again.');
  }
  function logout() {
    sessionStorage.removeItem('adith-admin'); sessionStorage.removeItem('adith-admin-pw');
    setAuthed(false); setData(null);
  }

  const stats = useMemo(() => {
    if (!data) return null;
    const pendingProofs = data.proofs.filter((p) => p.status === 'pending').length;
    const pendingWins = data.wins.filter((w) => w.status !== 'sent').length;
    const regular = data.prizes.filter((p) => !p.used && p.pool === 'regular').length;
    const launch = data.prizes.filter((p) => !p.used && p.pool === 'launch').length;
    const pointsTotal = data.waitlist.reduce((s, w) => s + w.points, 0);
    const top = [...data.waitlist].sort((a, b) => b.points - a.points)[0];
    return { pendingProofs, pendingWins, regular, launch, pointsTotal, top };
  }, [data]);

  const activity = useMemo(() => {
    if (!data) return [];
    const rows: { at: string; text: string; kind: string }[] = [
      ...data.waitlist.slice(0, 8).map((w) => ({ at: w.created_at, kind: 'Join', text: `${w.name} joined the waitlist` })),
      ...data.wins.slice(0, 8).map((w) => ({ at: w.created_at, kind: 'Win', text: `${w.email} won ${w.prize} (${w.game || 'game'})` })),
      ...data.proofs.slice(0, 8).map((p) => ({ at: p.created_at, kind: 'Proof', text: `${p.email} submitted ${taskLabel(p.task_id)} proof — ${p.status}` })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  }, [data]);

  if (!authed) return (
    <main className="gv">
      <section className="gv-card ga-login">
        <span className="gv-kicker">ADITH Giveaway</span>
        <h2 style={{ marginTop: 10 }}>Admin dashboard</h2>
        <p className="mut">Sign in to manage the waitlist, winners, proof approvals and prize pool.</p>
        <form onSubmit={login} className="gv-form" style={{ marginTop: 18 }}>
          <input type="password" placeholder="Admin password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
          <button className="btn pri" type="submit" disabled={loading}>{loading ? 'Checking…' : 'Open dashboard'}</button>
        </form>
        {msg && <p className="gv-msg">{msg}</p>}
      </section>
    </main>
  );

  const waitlistRows = (data?.waitlist ?? []).filter((w) =>
    !search || `${w.name} ${w.email} ${w.phone ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const winRows = (data?.wins ?? []).filter((w) => winFilter === 'all' || (winFilter === 'sent' ? w.status === 'sent' : w.status !== 'sent'));
  const pendingProofs = (data?.proofs ?? []).filter((p) => p.status === 'pending');
  const reviewedProofs = (data?.proofs ?? []).filter((p) => p.status !== 'pending');

  function exportCsv() {
    const head = 'Name,Email,WhatsApp,Points,Joined\n';
    const body = waitlistRows.map((w) =>
      [w.name, w.email, w.phone ?? '', w.points, w.created_at].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([head + body], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = 'adith-waitlist.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  async function act(key: string, fn: () => Promise<{ ok: boolean }>, okMsg: string) {
    setBusy(key);
    const r = await fn().catch(() => ({ ok: false }));
    setBusy('');
    setMsg(r.ok ? okMsg : 'That action failed. Refresh and try again.');
    if (r.ok) refresh();
  }

  return (
    <main className="gv ga">
      <header className="ga-head">
        <div>
          <span className="gv-kicker">ADITH Giveaway</span>
          <h1>Admin dashboard</h1>
          <p className="mut">Launch waitlist, games, winners and prizes — Sunday 10 January 2027.</p>
        </div>
        <div className="ga-head-actions">
          <button className="btn gv-btn-small" onClick={refresh} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
          <Link className="btn gv-btn-small" href="/giveaway">View giveaway</Link>
          <button className="btn gv-btn-small" onClick={logout}>Log out</button>
        </div>
      </header>

      {msg && <p className="gv-msg" role="status">{msg}</p>}
      {!data && loading && <p className="mut ga-loading">Loading dashboard data…</p>}
      {data && !data.ok && <p className="gv-msg">Could not load admin data. Log out and sign in again.</p>}

      <div className="ga-layout">
        <nav className="ga-nav" aria-label="Admin sections">
          {SECTIONS.map(([id, label]) => (
            <button key={id} className={section === id ? 'on' : ''} onClick={() => setSection(id)}>
              <span>{label}</span>
              {id === 'proofs' && stats && stats.pendingProofs > 0 && <span className="ga-count">{stats.pendingProofs}</span>}
              {id === 'winners' && stats && stats.pendingWins > 0 && <span className="ga-count">{stats.pendingWins}</span>}
              {id === 'waitlist' && data && <span className="ga-count ga-count-dim">{data.waitlistCount}</span>}
            </button>
          ))}
        </nav>

        <div className="ga-main">
          {section === 'overview' && data && stats && (<>
            <div className="ga-stats">
              <button className="ga-stat" onClick={() => setSection('waitlist')}><span>Waitlist members</span><b>{data.waitlistCount}</b><small>View all members</small></button>
              <button className="ga-stat" onClick={() => setSection('proofs')}><span>Proofs to verify</span><b>{stats.pendingProofs}</b><small>Target: within 12 hours</small></button>
              <button className="ga-stat" onClick={() => setSection('winners')}><span>Winners to reward</span><b>{stats.pendingWins}</b><small>{data.wins.length} wins total</small></button>
              <button className="ga-stat" onClick={() => setSection('prizes')}><span>Prizes available</span><b>{stats.regular + stats.launch}</b><small>{stats.regular} regular · {stats.launch} launch-day</small></button>
              <div className="ga-stat"><span>Points in circulation</span><b>{stats.pointsTotal.toLocaleString()}</b><small>Across all members</small></div>
              <div className="ga-stat"><span>Leaderboard leader</span><b className="ga-stat-name">{stats.top ? stats.top.name : '—'}</b><small>{stats.top ? `${stats.top.points.toLocaleString()} points` : 'No members yet'}</small></div>
            </div>
            <section className="ga-panel">
              <div className="ga-panel-head"><h2>Recent activity</h2></div>
              {activity.length === 0 ? <p className="ga-empty">Nothing yet. Joins, wins and proof submissions will appear here.</p> : (
                <ul className="ga-activity">{activity.map((a, i) => (
                  <li key={i}><Badge tone="dim">{a.kind}</Badge><span className="ga-activity-text">{a.text}</span><time>{fmtDate(a.at)}</time></li>
                ))}</ul>)}
            </section>
          </>)}

          {section === 'waitlist' && data && (
            <section className="ga-panel">
              <div className="ga-panel-head">
                <div><h2>Waitlist</h2><p className="mut">{data.waitlistCount} member{data.waitlistCount === 1 ? '' : 's'} joined for the 10 January launch.</p></div>
                <div className="ga-tools">
                  <input className="ga-search" placeholder="Search name, email or WhatsApp" value={search} onChange={(e) => setSearch(e.target.value)} />
                  <button className="btn gv-btn-small" onClick={exportCsv} disabled={waitlistRows.length === 0}>Export CSV</button>
                </div>
              </div>
              {waitlistRows.length === 0 ? <p className="ga-empty">{search ? 'No members match that search.' : 'No one has joined yet. Share the giveaway link to start filling the list.'}</p> : (
                <div className="ga-table-wrap"><table className="ga-table">
                  <thead><tr><th>Name</th><th>Email</th><th>WhatsApp</th><th className="ga-num">Points</th><th>Joined</th></tr></thead>
                  <tbody>{waitlistRows.map((w) => (
                    <tr key={w.id}><td><b>{w.name}</b></td><td>{w.email}</td><td>{w.phone || '—'}</td>
                      <td className="ga-num">{w.points.toLocaleString()}</td><td className="mut">{fmtDate(w.created_at)}</td></tr>
                  ))}</tbody>
                </table></div>)}
            </section>
          )}

          {section === 'winners' && data && (
            <section className="ga-panel">
              <div className="ga-panel-head">
                <div><h2>Winners</h2><p className="mut">Reward every pending winner, then mark it sent.</p></div>
                <div className="ga-filter">
                  {(['all', 'pending', 'sent'] as const).map((f) => (
                    <button key={f} className={winFilter === f ? 'on' : ''} onClick={() => setWinFilter(f)}>{f}</button>
                  ))}
                </div>
              </div>
              {winRows.length === 0 ? <p className="ga-empty">No {winFilter === 'all' ? '' : winFilter + ' '}winners yet.</p> : (
                <div className="ga-table-wrap"><table className="ga-table">
                  <thead><tr><th>Winner</th><th>Prize</th><th>Game</th><th>Won</th><th>Status</th><th></th></tr></thead>
                  <tbody>{winRows.map((w) => (
                    <tr key={w.id}><td>{w.email}</td><td><b>{w.prize}</b></td><td>{w.game || '—'}</td>
                      <td className="mut">{fmtDate(w.created_at)}</td><td>{statusBadge(w.status)}</td>
                      <td className="ga-row-action">{w.status !== 'sent' && (
                        <button className="btn gv-btn-small" disabled={busy === w.id}
                          onClick={() => act(w.id, () => adminMarkWinSent(adminPw(), w.id), 'Winner marked as sent.')}>
                          {busy === w.id ? 'Saving…' : 'Mark sent'}</button>)}</td></tr>
                  ))}</tbody>
                </table></div>)}
            </section>
          )}

          {section === 'proofs' && data && (<>
            <section className="ga-panel">
              <div className="ga-panel-head"><div><h2>Proof approvals</h2>
                <p className="mut">{pendingProofs.length} waiting. Approving credits the points immediately.</p></div></div>
              {pendingProofs.length === 0 ? <p className="ga-empty">Queue clear. New screenshot proofs will land here.</p> : (
                <div className="ga-proofs">{pendingProofs.map((p) => (
                  <article className="ga-proof" key={p.id}>
                    <button className="ga-proof-img" onClick={() => setZoom(p.image)} aria-label="Enlarge proof screenshot">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.image} alt={`Proof for ${taskLabel(p.task_id)}`} />
                    </button>
                    <div className="ga-proof-body">
                      <b>{taskLabel(p.task_id)}</b> <Badge tone="dim">+{p.points} pts</Badge>
                      <span className="mut ga-small">{p.name || 'Member'} · {p.email}</span>
                      <span className="mut ga-small">Submitted {fmtDate(p.created_at)}</span>
                      <div className="ga-proof-actions">
                        <button className="btn pri gv-btn-small" disabled={busy === p.id}
                          onClick={() => act(p.id, () => adminReviewProof(adminPw(), p.id, true), 'Proof approved — points credited.')}>Approve</button>
                        <button className="btn gv-btn-small" disabled={busy === p.id}
                          onClick={() => act(p.id, () => adminReviewProof(adminPw(), p.id, false), 'Proof rejected.')}>Reject</button>
                      </div>
                    </div>
                  </article>
                ))}</div>)}
            </section>
            {reviewedProofs.length > 0 && (
              <section className="ga-panel">
                <div className="ga-panel-head"><h2>Review history</h2></div>
                <div className="ga-table-wrap"><table className="ga-table">
                  <thead><tr><th>Member</th><th>Task</th><th className="ga-num">Points</th><th>Submitted</th><th>Status</th></tr></thead>
                  <tbody>{reviewedProofs.map((p) => (
                    <tr key={p.id}><td>{p.email}</td><td>{taskLabel(p.task_id)}</td>
                      <td className="ga-num">{p.points}</td><td className="mut">{fmtDate(p.created_at)}</td><td>{statusBadge(p.status)}</td></tr>
                  ))}</tbody>
                </table></div>
              </section>)}
          </>)}

          {section === 'prizes' && data && stats && (<>
            <section className="ga-panel">
              <div className="ga-panel-head"><div><h2>Prize pool</h2>
                <p className="mut">{stats.regular} regular available · {stats.launch} launch-day reserved · {data.prizes.filter((p) => p.used).length} won.</p></div></div>
              {data.prizes.length === 0 ? <p className="ga-empty">Pool is empty. Load prizes below — until then, wins are recorded as pending ₦1,000 prizes to reward manually.</p> : (
                <div className="ga-table-wrap"><table className="ga-table">
                  <thead><tr><th>Prize</th><th>Type</th><th>Pool</th><th>Status</th><th>Winner</th></tr></thead>
                  <tbody>{data.prizes.map((p) => (
                    <tr key={p.id}><td><b>{p.label}</b></td><td>{p.kind}</td>
                      <td>{p.pool === 'launch' ? <Badge tone="warn">launch-day</Badge> : <Badge tone="dim">regular</Badge>}</td>
                      <td>{p.used ? <Badge tone="dim">won</Badge> : <Badge tone="ok">available</Badge>}</td>
                      <td className="mut">{p.winner_email || '—'}</td></tr>
                  ))}</tbody>
                </table></div>)}
            </section>
            <section className="ga-panel">
              <div className="ga-panel-head"><div><h2>Load prizes</h2>
                <p className="mut">One prize per line: <code>kind amount code</code>. Add <code>launch</code> at the end to reserve it for launch day. Airtime, data and cash minimum ₦1,000.</p></div></div>
              <div className="gv-form gv-form-wide">
                <textarea rows={5} value={prizeText} onChange={(e) => setPrizeText(e.target.value)}
                  placeholder={'airtime 1000 1234-5678-9012-3456\ndata 1000\ncash 5000 launch\ndiscount 20 ZEROBYTE20'} />
                <button className="btn pri" disabled={busy === 'prizes' || !prizeText.trim()}
                  onClick={async () => {
                    setBusy('prizes');
                    const r = await adminAddPrizes(adminPw(), prizeText).catch(() => ({ ok: false, added: 0 }));
                    setBusy('');
                    setMsg(r.ok ? `${r.added} prize(s) added to the pool.` : 'No valid prizes found. Check the format — minimum ₦1,000.');
                    if (r.ok) { setPrizeText(''); refresh(); }
                  }}>{busy === 'prizes' ? 'Adding…' : 'Add prizes to pool'}</button>
              </div>
            </section>
          </>)}

          {section === 'help' && (
            <section className="ga-panel ga-help">
              <div className="ga-panel-head"><h2>Settings &amp; help</h2></div>
              <div className="ga-help-grid">
                <article><h3>Admin password</h3>
                  <p>Set <code>GIVEAWAY_ADMIN_PASSWORD</code> in the Vercel project environment variables to change it. Until then the default password works. Never share it outside the team.</p></article>
                <article><h3>How prizes flow</h3>
                  <p>Load prizes in the Prize pool section. Games draw only from the regular pool; launch-day prizes stay locked until 10 January. Winners appear under Winners — reward them, then mark sent.</p></article>
                <article><h3>How proofs flow</h3>
                  <p>Follow and share tasks need a screenshot. Proofs wait in Proof approvals; approve to credit points, reject if the screenshot does not show the task done. Aim to clear the queue within 12 hours.</p></article>
                <article><h3>Waitlist &amp; points</h3>
                  <p>Members join on the Join page and earn points from tasks and daily check-ins. The Waitlist section searches and exports the full list as CSV for launch-day invites.</p></article>
              </div>
            </section>
          )}
        </div>
      </div>

      {zoom && (
        <div className="ga-lightbox" role="dialog" aria-label="Proof screenshot enlarged" onClick={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="Proof screenshot enlarged" />
          <span>Tap anywhere to close</span>
        </div>
      )}
    </main>
  );
}
