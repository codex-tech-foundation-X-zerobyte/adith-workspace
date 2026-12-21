import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { PageHead, StatRow, initials } from '@/components/ws/Bits';
import { when } from '@/lib/names';

const sev = (a: string) => (/rejected|deleted|revoked|suspended|removed/.test(a) ? ['High', 'var(--no)'] : /approved|published|created|linked|shared|ai/.test(a) ? ['Info', 'var(--ac)'] : ['Normal', 'var(--mut)']);

const CATS = ['All', 'Sign-in', 'Permissions', 'Documents', 'Approvals', 'Admin'];
// Filter groups from the design, mapped to the real action names written by the database.
const catOf = (a: string) => /^(membership|api_token)\./.test(a) ? 'Permissions' : /^document\./.test(a) ? 'Documents' : /^approval\./.test(a) ? 'Approvals' : /^(auth|signin|login)/.test(a) ? 'Sign-in' : 'Admin';

const PAGE = 10; // Samuel, 21 Dec: audit log was too long — 10 short rows per page.
const clip = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } as const;

export default async function Audit({ searchParams }: { searchParams: Promise<{ cat?: string; page?: string }> }) {
  const sp = await searchParams, cat = CATS.includes(sp.cat ?? '') ? sp.cat! : 'All';
  const supabase = await createClient();
  const [{ data: log }, { data: cos }, { data: profs }] = await Promise.all([
    supabase.from('audit_log').select('id, actor_id, company_id, action, target_type, metadata, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('companies').select('id, name, accent'), supabase.from('profiles').select('id, full_name, email'),
  ]);
  const co = new Map((cos ?? []).map((c) => [c.id, c])), who = new Map((profs ?? []).map((p) => [p.id, p.full_name || p.email || 'System']));
  const all = log ?? [], rows = cat === 'All' ? all : all.filter((r) => catOf(r.action) === cat), now = Date.now();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1));
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  const href = (p: number) => `/hq/audit${cat === 'All' ? (p > 1 ? `?page=${p}` : '') : `?cat=${encodeURIComponent(cat)}${p > 1 ? `&page=${p}` : ''}`}`;
  // Compact page numbers: 1 … 4 5 6 … 10
  const nums = [...new Set([1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
  const hours = Array.from({ length: 24 }, (_, i) => all.filter((r) => Math.floor((now - new Date(r.created_at).getTime()) / 3600000) === 23 - i).length), hmax = Math.max(1, ...hours);
  return (
    <>
      <PageHead title="Audit log" sub="Every sensitive action, recorded and filterable." />
      <StatRow stats={[{ label: 'Events today', value: all.filter((r) => now - new Date(r.created_at).getTime() < 864e5).length }, { label: 'High severity', value: all.filter((r) => sev(r.action)[0] === 'High').length, color: 'var(--no)' }, { label: 'Permission changes', value: all.filter((r) => catOf(r.action) === 'Permissions').length, color: 'var(--warn)' }, { label: 'Document events', value: all.filter((r) => catOf(r.action) === 'Documents').length }]} />
      <div className="gl cd stg"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ fontSize: 19 }}>Events per hour</h3><span className="mut" style={{ fontSize: 13 }}>Last 24 hours</span></div>
        <div role="img" aria-label="Events per hour over the last 24 hours" style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110, marginTop: 18 }}>{hours.map((n, i) => <i key={i} className="hv" style={{ flex: 1, height: `${Math.max(6, (n / hmax) * 100)}%`, background: n ? 'var(--ac)' : 'var(--tx)', borderRadius: '6px 6px 0 0', animationDelay: `${i * 0.03}s` }} />)}</div></div>
      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '14px 22px' }}>{CATS.map((c) => <Link key={c} href={c === 'All' ? '/hq/audit' : `/hq/audit?cat=${encodeURIComponent(c)}`} className={`pill2${c === cat ? ' on' : ''}`}>{c}</Link>)}</div>
        <div className="tr aud mono mut" style={{ borderTop: 0, fontSize: 11 }}><span>Time</span><span>Actor</span><span>Action</span><span className="hm">Target</span><span className="hm">Company</span><span>Severity</span></div>
        {rows.length === 0 && <div className="mut" style={{ padding: '18px 22px' }}>Nothing recorded yet.</div>}
        {pageRows.map((e) => { const c = e.company_id ? co.get(e.company_id) : null, [s, sc] = sev(e.action), m = (e.metadata ?? {}) as { title?: string; name?: string };
          const actor = e.actor_id ? who.get(e.actor_id) ?? 'Someone' : 'System', target = m.title ?? m.name ?? e.target_type ?? '—';
          return (
          <details key={e.id} className="aud-row">
            <summary className="tr aud" title="Tap to see the full entry">
              <span className="mut" style={clip}>{when(e.created_at)}</span>
              <span style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}><span className="av" style={{ width: 26, height: 26, flex: 'none' }}>{initials(actor === 'System' ? 'S' : actor)}</span><span style={clip} title={actor}>{actor}</span></span>
              <span style={clip} title={e.action}>{e.action}</span><span className="hm mut" style={clip} title={target}>{target}</span>
              <span className="hm" style={clip}>{c ? <span className="chip" style={{ color: c.accent }}>{c.name.split(' ')[0]}</span> : <span className="chip mut">Group</span>}</span>
              <span style={{ ...clip, color: sc }}>&#9679; {s}</span>
            </summary>
            <div className="mut" style={{ padding: '0 22px 14px', fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
              <b style={{ color: 'var(--ink)' }}>{e.action}</b> · {target} · by {actor} · {c ? c.name : 'Group'} · {new Date(e.created_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </div>
          </details>); })}
        {rows.length > 0 && (
          <nav aria-label="Audit log pages" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '14px 22px', borderTop: '1px solid var(--gb)' }}>
            <span className="mut" style={{ fontSize: 13 }} role="status">Showing {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, rows.length)} of {rows.length}</span>
            {pages > 1 && (
              <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {page > 1 ? <Link className="pb" href={href(page - 1)} style={{ textDecoration: 'none' }}>← Previous</Link> : <span className="pb" aria-disabled="true" style={{ opacity: .4 }}>← Previous</span>}
                {nums.map((n, i) => (
                  <span key={n} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    {i > 0 && nums[i - 1] < n - 1 && <span className="mut" aria-hidden="true">…</span>}
                    {n === page
                      ? <span className="pill2 on" aria-current="page" style={{ minWidth: 34, justifyContent: 'center', padding: '0 10px' }}>{n}</span>
                      : <Link className="pill2" href={href(n)} aria-label={`Page ${n}`} style={{ minWidth: 34, justifyContent: 'center', padding: '0 10px', textDecoration: 'none' }}>{n}</Link>}
                  </span>
                ))}
                {page < pages ? <Link className="pb" href={href(page + 1)} style={{ textDecoration: 'none' }}>Next →</Link> : <span className="pb" aria-disabled="true" style={{ opacity: .4 }}>Next →</span>}
              </span>
            )}
          </nav>
        )}
      </div>
    </>
  );
}
