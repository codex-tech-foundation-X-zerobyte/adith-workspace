import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import TokenCreator from '@/components/TokenCreator';
import { when } from '@/lib/names';
import { revokeToken } from './actions';
import { siteOrigin } from '@/lib/origin';

export const metadata: Metadata = { title: 'AI connection' };

export default async function AiConnection() {
  const a = await getAccess();
  const url = `${await siteOrigin()}/api/mcp`;
  const supabase = await createClient();
  const { data } = await supabase.from('api_tokens').select('id, name, prefix, scope, company_id, expires_at, last_used_at, revoked_at, created_at').order('created_at', { ascending: false }).limit(50);
  const tokens = data ?? [];
  const staffCompanies = a?.isHq ? a.companies : a?.staff ?? [];
  const canCreate = !!a && (a.isHq || a.staff.length > 0);
  const name = (id: string | null) => (id ? a?.companies.find((c) => c.id === id)?.name ?? 'One company' : 'All companies');
  const state = (t: { revoked_at: string | null; expires_at: string }) => (t.revoked_at ? 'Revoked' : new Date(t.expires_at) < new Date() ? 'Expired' : 'Active');
  return (
    <>
      <h1 style={{ fontSize: 36 }}>AI connection</h1>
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
