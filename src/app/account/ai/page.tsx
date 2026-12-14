import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import TokenCreator from '@/components/TokenCreator';
import { when } from '@/lib/names';
import { revokeToken } from './actions';
import { siteOrigin } from '@/lib/origin';
import { TOOLS } from '@/lib/mcp';
import Link from 'next/link';

export const metadata: Metadata = { title: 'AI and MCP' };

const WRITE = new Set(TOOLS.filter((t) => t.write).map((t) => t.name));
const label = (t: string) => t.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export default async function AiConnection() {
  const a = await getAccess();
  const url = `${await siteOrigin()}/api/mcp`;
  const supabase = await createClient();
  const { data } = await supabase.from('api_tokens').select('id, name, prefix, scope, company_id, expires_at, last_used_at, revoked_at, created_at').order('created_at', { ascending: false }).limit(50);
  const tokens = data ?? [];
  const [{ data: actRows }, { data: useRows }] = await Promise.all([supabase.rpc('my_ai_activity', { p_limit: 12 }), supabase.rpc('my_ai_usage')]);
  const activity = (actRows ?? []) as { tool: string; result: string; approval: string | null; created_at: string }[];
  const usage = ((useRows ?? [])[0] ?? { total: 0, done: 0, refused: 0, waiting: 0, failed: 0 }) as { total: number; done: number; refused: number; waiting: number; failed: number };
  const active = tokens.filter((t) => !t.revoked_at && new Date(t.expires_at) > new Date());
  const chip = (r: { tool: string; result: string }) => r.result === 'ok' ? (WRITE.has(r.tool) ? { t: 'Changed', c: 'var(--ca)' } : { t: 'Read', c: 'var(--ac)' }) : r.result === 'needs_confirmation' ? { t: 'Confirmation needed', c: 'var(--warn)' } : r.result === 'denied' ? { t: 'Refused', c: 'var(--no)' } : { t: 'Failed', c: 'var(--no)' };
  const staffCompanies = a?.isHq ? a.companies : a?.staff ?? [];
  const canCreate = !!a && (a.isHq || a.staff.length > 0);
  const name = (id: string | null) => (id ? a?.companies.find((c) => c.id === id)?.name ?? 'One company' : 'All companies');
  const state = (t: { revoked_at: string | null; expires_at: string }) => (t.revoked_at ? 'Revoked' : new Date(t.expires_at) < new Date() ? 'Expired' : 'Active');
  return (
    <>
      <h1 style={{ fontSize: 36 }}>AI and MCP</h1>
      <p className="mut" style={{ maxWidth: 640, marginBottom: 18 }}>Assistants and tools that never exceed your own permissions.</p>
      <div className="card" style={{ marginBottom: 24, borderColor: 'var(--ac)' }}>
        <strong style={{ fontWeight: 500 }}>AI inherits your access, never more</strong>
        <p className="mut" style={{ margin: '6px 0 0', fontSize: 14 }}>Sensitive actions need your confirmation. Every tool call is logged and can be revoked.</p>
      </div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', marginBottom: 28 }}>
        <div className="card"><div className="mono mut" style={{ marginBottom: 10 }}>Assistants</div>
          {active.slice(0, 5).map((t) => <div key={t.id} style={{ padding: '8px 0', borderTop: '1px solid var(--bd)', fontSize: 14 }}>{t.name}<div className="mut" style={{ fontSize: 12 }}>{t.scope === 'read' ? 'Read only' : 'Read and update'} · {name(t.company_id)} · {t.last_used_at ? `used ${when(t.last_used_at)}` : 'never used'}</div></div>)}
          {active.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No assistant is connected. Connect one below.</p>}</div>
        <div className="card"><div className="mono mut" style={{ marginBottom: 10 }}>MCP servers</div>
          <div style={{ fontSize: 14 }}>ADITH workspace<div className="mut" style={{ fontSize: 12 }}>{TOOLS.length} tools · {TOOLS.filter((t) => !t.write).length} read, {WRITE.size} change records · read-only tokens see only the read tools</div></div>
          {a?.isHq && <Link href="/hq/ai-operations" style={{ display: 'inline-block', marginTop: 12, fontSize: 13, color: 'var(--ac)' }}>Switch tools on or off (HQ)</Link>}</div>
        <div className="card"><div className="mono mut" style={{ marginBottom: 10 }}>Usage this month</div>
          <div style={{ fontSize: 30 }}>{usage.total}</div><div className="mut" style={{ fontSize: 13 }}>tool calls by your assistants</div>
          {usage.total > 0 && <div style={{ display: 'flex', height: 8, borderRadius: 99, overflow: 'hidden', marginTop: 12, background: 'var(--bg2)' }} role="img" aria-label={`${usage.done} done, ${usage.waiting} waiting, ${usage.refused} refused, ${usage.failed} failed`}>
            <i style={{ width: `${(usage.done / usage.total) * 100}%`, background: 'var(--ac)' }} /><i style={{ width: `${(usage.waiting / usage.total) * 100}%`, background: 'var(--warn)' }} /><i style={{ width: `${((usage.refused + usage.failed) / usage.total) * 100}%`, background: 'var(--no)' }} /></div>}
          <div className="mut" style={{ fontSize: 12, marginTop: 8 }}>{usage.done} done · {usage.waiting} waiting for you · {usage.refused} refused · {usage.failed} failed</div></div>
      </div>
      <div className="card" style={{ marginBottom: 28 }}><div className="mono mut" style={{ marginBottom: 6 }}>Tool activity</div>
        {activity.map((r, i) => { const c = chip(r); return <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--bd)', fontSize: 14, flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 200px' }}>{label(r.tool)}</span><span className="mut" style={{ fontSize: 12 }}>{when(r.created_at)}</span><span className="tag" style={{ color: c.c }}>{c.t}</span></div>; })}
        {activity.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '8px 0 0' }}>Nothing yet. When your assistant uses a tool it appears here.</p>}</div>
      <p className="mut" style={{ maxWidth: 640 }}>Let your own AI assistant look things up in the workspace, such as projects, overdue tasks, approvals and meetings. It can only see what you can see, and you choose whether it can also add tasks and change their status. Everything it changes is recorded in the audit log.</p>
      {canCreate && (
        <div className="card" style={{ marginBottom: 24 }}>
          <strong style={{ fontWeight: 500 }}>Connect Claude or ChatGPT by signing in (no token needed)</strong>
          <p className="mut" style={{ margin: '8px 0 10px', fontSize: 14 }}>Use this address. You sign in to ADITH and choose what the app may do. Your site must be on its public https address, because the AI app connects from the internet.</p>
          <code style={{ display: 'block', padding: 12, borderRadius: 12, background: 'var(--bg2)', overflowWrap: 'anywhere', fontSize: 13, userSelect: 'all' }}>{url}</code>
          <p className="mut" style={{ margin: '12px 0 4px', fontSize: 14 }}><strong style={{ fontWeight: 500 }}>Claude</strong> (web, desktop, phone): Customize, Connectors, Add custom connector. Paste the address. If asked, choose Sign in now and Register automatically (not “Claude’s published identity”). Leave request headers empty. On Team or Enterprise, an owner adds it under Organization settings, Connectors, and members then click Connect.</p>
          <p className="mut" style={{ margin: '4px 0 0', fontSize: 14 }}><strong style={{ fontWeight: 500 }}>ChatGPT</strong>: Settings, Apps, Advanced settings, turn on Developer mode, then Create and paste the address with OAuth as the sign-in type. Developer mode is needed, and on Plus and Pro it is read-only. Your plan or workspace admin decides whether it is available.</p>
        </div>)}
      {canCreate ? <TokenCreator companies={staffCompanies.map((c) => ({ id: c.id, name: c.name }))} /> : <p className="card" role="status">AI connections are for staff and HQ. Ask your company admin if you need one.</p>}
      <div className="card" style={{ marginBottom: 32 }}>
        <strong style={{ fontWeight: 500 }}>Good to know</strong>
        <ul className="mut" style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
          <li>Treat a token like a password. Anyone who has it can use your access until it expires or you revoke it.</li>
          <li>Text written by people in the workspace (task titles, request details) is passed to your AI as data. Keep read-only tokens for assistants you do not fully trust.</li>
          <li>If your staff access ends, the token stops working at once.</li>
        </ul>
      </div>
      <h2 style={{ fontSize: 22 }}>Your tokens</h2>
      {tokens.length === 0 ? <p className="mut">You have no tokens yet.</p> : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Name</th><th>Access</th><th>Companies</th><th>Status</th><th>Last used</th><th></th></tr></thead>
          <tbody>{tokens.map((t) => { const s = state(t); return (
            <tr key={t.id}>
              <td>{t.name}<div className="mut mono" style={{ fontSize: 11 }}>{t.prefix}…</div></td>
              <td className="mut">{t.scope === 'read' ? 'Read only' : 'Read and update'}</td>
              <td className="mut">{name(t.company_id)}</td>
              <td><span className="tag" style={s === 'Active' ? { color: 'var(--ac)' } : undefined}>{s}</span><div className="mut" style={{ fontSize: 12 }}>{s === 'Active' ? `until ${when(t.expires_at)}` : ''}</div></td>
              <td className="mut">{t.last_used_at ? when(t.last_used_at) : 'Never'}</td>
              <td>{s === 'Active' && <form action={revokeToken.bind(null, t.id)}><button className="btn" type="submit" aria-label={`Revoke ${t.name}`}>Revoke</button></form>}</td>
            </tr>); })}</tbody></table></div>)}
    </>
  );
}
