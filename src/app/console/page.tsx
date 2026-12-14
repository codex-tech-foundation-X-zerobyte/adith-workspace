'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Logo from '@/components/Logo';
import { clearAdithSession, loadAdithSession, signInWithAdith } from '@/lib/adith-id';

// ADITH developer console (beta). Sign in with Dex; data from /api/console,
// which verifies the Dex ID token server-side on every request.

type Any = Record<string, any>;
const SECTIONS = ['Dashboard', 'Apps', 'API Keys', 'Webhooks', 'Logs & Analytics', 'Team', 'Billing', 'Settings'] as const;

function DexSyncBadge({ app }: { app: Any }) {
  const st = app.dex_sync_status || 'pending';
  if (st === 'synced') return <span className="tag dc-sync ok">Dex synced</span>;
  if (st === 'failed') return <span className="tag dc-sync failed">Sync failed</span>;
  return <span className="tag dc-sync pending">Sync pending</span>;
}

export default function ConsolePage() {
  const [data, setData] = useState<Any | null>(null);
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('Dashboard');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [secret, setSecret] = useState<{ label: string; value: string; note?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<ReturnType<typeof loadAdithSession>>(null);
  const [selectedApp, setSelectedApp] = useState('');

  const token = () => loadAdithSession()?.idToken || '';
  const load = useCallback(async () => {
    const t = token();
    if (!t) return;
    const res = await fetch('/api/console', { headers: { authorization: `Bearer ${t}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body.error || 'Could not load the console. Sign in again.'); return; }
    setData(body); setError('');
    if (!selectedApp && body.apps?.[0]) setSelectedApp(body.apps[0].id);
  }, [selectedApp]);

  useEffect(() => { setSession(loadAdithSession()); }, []);
  useEffect(() => { if (session?.idToken) void load(); }, [session, load]);

  const act = async (payload: Any, secretLabel?: string) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await fetch('/api/console', {
        method: 'POST',
        headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Action failed.');
      const shown = body.api_key || body.client_secret || body.signing_secret;
      if (shown && secretLabel) setSecret({ label: secretLabel, value: shown, note: body.note });
      else if (body.note) setNotice(body.note);
      else setNotice('Saved.');
      await load();
      return body;
    } catch (e) { setError(e instanceof Error ? e.message : 'Action failed.'); }
    finally { setBusy(false); }
  };

  const apps: Any[] = data?.apps ?? [];
  const app = apps.find((a) => a.id === selectedApp) || apps[0];
  const keys: Any[] = (data?.keys ?? []).filter((k: Any) => !app || k.app_id === app.id);
  const hooks: Any[] = (data?.webhooks ?? []).filter((h: Any) => !app || h.app_id === app.id);
  const deliveries: Any[] = data?.deliveries ?? [];
  const mauPct = data ? Math.min(100, Math.round((data.mau / data.plan.mau) * 100)) : 0;
  const maxDay = useMemo(() => Math.max(1, ...(data?.mauSeries ?? []).map((d: Any) => d.users)), [data]);

  if (!session?.idToken) {
    return (
      <main className="dc-gate">
        <div className="dc-gate-card">
          <Link href="/" className="logo" style={{ justifyContent: 'center' }}><Logo size={26} />ADITH</Link>
          <span className="dc-beta">Developer Console · Beta</span>
          <h1>Build with ADITH</h1>
          <p className="mut">Create apps, get API keys, set up webhooks and track monthly active users. Sign in with your Dex account to continue. Billing is not switched on yet — the beta is free.</p>
          <button className="btn pri dc-wide" onClick={() => void signInWithAdith('console')}>Sign in with Dex</button>
          <p className="mut" style={{ fontSize: 14 }}>New here? <Link href="/docs" style={{ color: 'var(--ac)' }}>Read the quickstart</Link> · <Link href="/legal/developer-terms" style={{ color: 'var(--ac)' }}>Developer terms</Link></p>
        </div>
      </main>
    );
  }

  return (
    <div className="dc">
      <aside className="dc-side">
        <Link href="/" className="logo"><Logo size={22} />ADITH</Link>
        <span className="dc-beta">Developer Console · Beta</span>
        <nav aria-label="Console">
          {SECTIONS.map((s) => (
            <button key={s} className={`dc-nav${section === s ? ' on' : ''}`} onClick={() => setSection(s)}>{s}</button>
          ))}
        </nav>
        <div className="dc-side-foot">
          <Link href="/docs">Docs</Link>
          <Link href="/legal/developer-terms">Developer terms</Link>
          <a href="https://adith-id.onrender.com/account" target="_blank" rel="noreferrer">Dex account</a>
          <button className="dc-signout" onClick={() => { clearAdithSession(); window.location.href = '/console'; }}>Sign out</button>
        </div>
      </aside>

      <main className="dc-main">
        <header className="dc-head">
          <div>
            <h1>{section}</h1>
            <p className="mut">{data?.user?.name || session.name || 'Developer'} · {data?.user?.email || session.email || ''} · {data?.plan?.name || 'Free (Beta)'}</p>
          </div>
          {apps.length > 0 && (
            <label className="dc-apppick">App
              <select value={app?.id || ''} onChange={(e) => setSelectedApp(e.target.value)}>
                {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
        </header>

        <div className="dc-banner">Beta mode: everything is free, billing comes soon. Limits shown are beta quotas with soft warnings — nothing is charged.</div>
        {error && <div className="dc-alert err" role="alert">{error} <button onClick={() => void signInWithAdith('console')}>Sign in again</button></div>}
        {notice && <div className="dc-alert ok" role="status">{notice}</div>}
        {secret && (
          <div className="dc-alert secret" role="alert">
            <strong>{secret.label}</strong>
            <code>{secret.value}</code>
            <span>{secret.note || 'Copy it now — shown once.'}</span>
            <button onClick={() => void navigator.clipboard?.writeText(secret.value)}>Copy</button>
            <button onClick={() => setSecret(null)}>Done</button>
          </div>
        )}
        {!data && !error && <p className="mut">Loading your console…</p>}

        {data && section === 'Dashboard' && (
          <>
            <div className="dc-stats">
              <div className="stat"><span>Apps</span><strong>{apps.length} / {data.plan.apps}</strong><small>Free Beta quota</small></div>
              <div className="stat"><span>Monthly active users</span><strong>{data.mau} / {data.plan.mau.toLocaleString()}</strong><small>{mauPct}% of quota{mauPct >= 80 ? ' — approaching limit' : ''}</small></div>
              <div className="stat"><span>API keys</span><strong>{(data.keys ?? []).filter((k: Any) => k.status === 'active').length} active</strong><small>Test and live environments</small></div>
              <div className="stat"><span>Webhooks</span><strong>{(data.webhooks ?? []).length}</strong><small>{deliveries.filter((d) => d.ok).length} recent deliveries OK</small></div>
            </div>
            <div className="dc-card">
              <h2>Usage vs quota</h2>
              <div className="dc-meter"><i style={{ width: `${mauPct}%` }} /></div>
              <p className="mut">MAU counts distinct users on <code>user.signed_in</code> events sent to <code>POST /api/v1/events</code> this month. See <Link href="/docs/api">API docs</Link>.</p>
            </div>
            <div className="dc-card">
              <h2>Recent activity</h2>
              {(data.audit ?? []).length === 0 ? <p className="mut">No activity yet. Create your first app to get started.</p> : (
                <table><tbody>{data.audit.slice(0, 10).map((a: Any) => <tr key={a.id}><td>{a.action}</td><td className="mut">{a.detail || ''}</td><td className="mut">{new Date(a.created_at).toLocaleString()}</td></tr>)}</tbody></table>
              )}
            </div>
          </>
        )}

        {data && section === 'Apps' && (
          <>
            <form className="dc-card" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act({ action: 'create_app', name: f.get('name'), description: f.get('description'), homepage_url: f.get('homepage_url'), logo_url: f.get('logo_url'), redirect_urls: f.get('redirect_urls') }, 'Client secret'); e.currentTarget.reset(); }}>
              <h2>Create app</h2>
              <label>App name<input name="name" required minLength={2} placeholder="My product" /></label>
              <label>Description<input name="description" placeholder="Shown on the Dex consent screen" /></label>
              <div className="dc-row">
                <label>Homepage URL<input name="homepage_url" type="url" placeholder="https://example.com" /></label>
                <label>Logo URL<input name="logo_url" type="url" placeholder="https://example.com/logo.png" /></label>
              </div>
              <label>Redirect URLs (one per line)<textarea name="redirect_urls" rows={3} placeholder="https://example.com/auth/callback" /></label>
              <p className="mut">Creating an app registers it with Dex automatically — it is ready for Sign in with Dex straight away. The sync status shows on the app card.</p>
              <button className="btn pri" disabled={busy}>Create app + issue credentials</button>
            </form>
            {apps.some((a) => (a.dex_sync_status || 'pending') !== 'synced') && (
              <div className="dc-card">
                <h2>Dex registration</h2>
                <p className="mut">Some apps are not registered with Dex yet (created before auto-registration, or Dex was unreachable). Sync them all now — Sign in with Dex works once an app shows “Dex synced”.</p>
                <button className="btn pri" disabled={busy} onClick={() => void act({ action: 'backfill_dex_sync' })}>Sync all pending apps to Dex</button>
              </div>
            )}
            {apps.map((a) => (
              <div className="dc-card" key={a.id}>
                <h2>{a.name} <span className="tag">{a.status}</span> <DexSyncBadge app={a} /></h2>
                <p className="mut">{a.description || 'No description.'}</p>
                <p>Client ID<br /><code>{a.client_id}</code></p>
                <p className="mut">Redirect URLs: {(a.redirect_urls ?? []).join(', ') || 'none yet'}</p>
                {(a.dex_sync_status || 'pending') !== 'synced' && (
                  <p className="mut">Not registered with Dex yet{a.dex_sync_error ? <> — {a.dex_sync_error}</> : ''}. Sign in with Dex will not work for this app until sync succeeds.</p>
                )}
                {a.dex_sync_status === 'synced' && a.dex_synced_at && (
                  <p className="mut">Registered with Dex · last synced {new Date(a.dex_synced_at).toLocaleString()}</p>
                )}
                <div className="dc-actions">
                  <button className="btn" disabled={busy} onClick={() => { setSelectedApp(a.id); setSection('API Keys'); }}>API keys</button>
                  {(a.dex_sync_status || 'pending') !== 'synced' && (
                    <button className="btn" disabled={busy} onClick={() => void act({ action: 'retry_dex_sync', app_id: a.id })}>Retry sync</button>
                  )}
                  <button className="btn" disabled={busy} onClick={() => void act({ action: 'rotate_client_secret', app_id: a.id }, 'New client secret')}>Rotate client secret</button>
                  <button className="btn" disabled={busy} onClick={() => void act({ action: 'update_app', app_id: a.id, name: a.name, description: a.description || '', homepage_url: a.homepage_url || '', logo_url: a.logo_url || '', redirect_urls: (a.redirect_urls ?? []).join('\n'), status: a.status === 'active' ? 'disabled' : 'active' })}>{a.status === 'active' ? 'Disable' : 'Enable'}</button>
                  <button className="btn dc-danger" disabled={busy} onClick={() => { if (confirm(`Delete ${a.name}? Keys and webhooks go too.`)) void act({ action: 'delete_app', app_id: a.id }); }}>Delete</button>
                </div>
              </div>
            ))}
          </>
        )}

        {data && section === 'API Keys' && (
          <>
            {!app && <p className="mut">Create an app first, then issue keys for it.</p>}
            {app && (
              <form className="dc-card" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act({ action: 'create_key', app_id: app.id, name: f.get('name'), environment: f.get('environment') }, 'API key'); e.currentTarget.reset(); }}>
                <h2>New key for {app.name}</h2>
                <div className="dc-row">
                  <label>Key name<input name="name" placeholder="Server key" /></label>
                  <label>Environment<select name="environment"><option value="test">Test</option><option value="live">Live</option></select></label>
                </div>
                <p className="mut">Scopes: events:write, usage:read. Keys are shown once and stored hashed.</p>
                <button className="btn pri" disabled={busy}>Create key</button>
              </form>
            )}
            <div className="dc-card"><h2>Keys</h2>
              {keys.length === 0 ? <p className="mut">No keys yet for this app.</p> : (
                <div className="dc-tablewrap"><table><thead><tr><th>Name</th><th>Key</th><th>Env</th><th>Status</th><th>Last used</th><th /></tr></thead>
                  <tbody>{keys.map((k) => <tr key={k.id}><td>{k.name}</td><td><code>{k.key_prefix}…</code></td><td>{k.environment}</td><td>{k.status}</td><td className="mut">{k.last_used_at ? new Date(k.last_used_at).toLocaleString() : 'never'}</td>
                    <td>{k.status === 'active' && <button className="btn dc-danger" disabled={busy} onClick={() => void act({ action: 'revoke_key', key_id: k.id })}>Revoke</button>}</td></tr>)}</tbody></table></div>
              )}
            </div>
          </>
        )}

        {data && section === 'Webhooks' && (
          <>
            {!app && <p className="mut">Create an app first, then add webhooks.</p>}
            {app && (
              <form className="dc-card" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act({ action: 'create_webhook', app_id: app.id, url: f.get('url'), events: f.getAll('events') }, 'Webhook signing secret'); e.currentTarget.reset(); }}>
                <h2>New webhook for {app.name}</h2>
                <label>Endpoint URL<input name="url" type="url" required placeholder="https://example.com/webhooks/adith" /></label>
                <fieldset className="dc-checks"><legend>Events</legend>
                  {(data.webhookEvents as string[]).map((ev) => <label key={ev}><input type="checkbox" name="events" value={ev} defaultChecked={ev === 'ping'} /> {ev}</label>)}
                </fieldset>
                <button className="btn pri" disabled={busy}>Create webhook</button>
              </form>
            )}
            <div className="dc-card"><h2>Endpoints</h2>
              {hooks.length === 0 ? <p className="mut">No webhooks yet for this app.</p> : hooks.map((h) => (
                <div key={h.id} className="dc-hook">
                  <div><code>{h.url}</code><p className="mut">{(h.events ?? []).join(', ')} · secret {h.secret_prefix}… · {h.status}</p></div>
                  <div className="dc-actions">
                    <button className="btn" disabled={busy} onClick={() => void act({ action: 'test_webhook', webhook_id: h.id })}>Send test ping</button>
                    <button className="btn dc-danger" disabled={busy} onClick={() => void act({ action: 'delete_webhook', webhook_id: h.id })}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="dc-card"><h2>Delivery log</h2>
              {deliveries.length === 0 ? <p className="mut">No deliveries yet. Send a test ping.</p> : (
                <div className="dc-tablewrap"><table><thead><tr><th>Event</th><th>Result</th><th>Attempts</th><th>When</th><th /></tr></thead>
                  <tbody>{deliveries.slice(0, 20).map((d) => <tr key={d.id}><td>{d.event}</td><td>{d.ok ? `OK (${d.status_code})` : d.error || `Failed (${d.status_code ?? 'no response'})`}</td><td>{d.attempts}</td><td className="mut">{new Date(d.created_at).toLocaleString()}</td>
                    <td>{!d.ok && <button className="btn" disabled={busy} onClick={() => void act({ action: 'retry_delivery', delivery_id: d.id })}>Retry</button>}</td></tr>)}</tbody></table></div>
              )}
            </div>
          </>
        )}

        {data && section === 'Logs & Analytics' && (
          <>
            <div className="dc-card"><h2>Daily active users (sign-in events, last 30 days with data)</h2>
              {(data.mauSeries ?? []).length === 0 ? <p className="mut">No sign-in events yet. Send <code>user.signed_in</code> events from your app — see <Link href="/docs/api">API docs</Link>.</p> : (
                <div className="dc-chart">{data.mauSeries.map((d: Any) => (
                  <div key={d.day} className="dc-bar" title={`${d.day}: ${d.users} users`}><i style={{ height: `${Math.max(6, (d.users / maxDay) * 100)}%` }} /><span>{d.day.slice(5)}</span></div>
                ))}</div>
              )}
            </div>
            <div className="dc-card"><h2>Recent usage events</h2>
              {(data.usage ?? []).length === 0 ? <p className="mut">No events recorded yet.</p> : (
                <div className="dc-tablewrap"><table><thead><tr><th>Event</th><th>User</th><th>Env</th><th>When</th></tr></thead>
                  <tbody>{data.usage.slice(0, 30).map((e: Any) => <tr key={e.id}><td>{e.event}</td><td className="mut">{e.user_ref || '—'}</td><td>{e.environment}</td><td className="mut">{new Date(e.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>
              )}
            </div>
            <div className="dc-card"><h2>Audit log</h2>
              {(data.audit ?? []).length === 0 ? <p className="mut">Nothing yet.</p> : (
                <table><tbody>{data.audit.map((a: Any) => <tr key={a.id}><td>{a.action}</td><td className="mut">{a.detail || ''}</td><td className="mut">{new Date(a.created_at).toLocaleString()}</td></tr>)}</tbody></table>
              )}
            </div>
          </>
        )}

        {data && section === 'Team' && (
          <>
            <form className="dc-card" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act({ action: 'invite_member', email: f.get('email'), role: f.get('role') }); e.currentTarget.reset(); }}>
              <h2>Invite teammate</h2>
              <div className="dc-row">
                <label>Email<input name="email" type="email" required placeholder="teammate@example.com" /></label>
                <label>Role<select name="role" defaultValue="developer"><option value="admin">Admin</option><option value="developer">Developer</option><option value="viewer">Viewer</option></select></label>
              </div>
              <p className="mut">They get access when they sign in to this console with Dex using that email. Invite emails are not sent in beta — tell them yourself.</p>
              <button className="btn pri" disabled={busy}>Save invite</button>
            </form>
            <div className="dc-card"><h2>Members</h2>
              {(data.team ?? []).length === 0 ? <p className="mut">Just you so far.</p> : (
                <div className="dc-tablewrap"><table><thead><tr><th>Email</th><th>Role</th><th>Status</th><th /></tr></thead>
                  <tbody>{data.team.map((m: Any) => <tr key={m.id}><td>{m.email}</td><td>{m.role}</td><td>{m.status}</td>
                    <td><button className="btn dc-danger" disabled={busy} onClick={() => void act({ action: 'remove_member', member_id: m.id })}>Remove</button></td></tr>)}</tbody></table></div>
              )}
            </div>
          </>
        )}

        {data && section === 'Billing' && (
          <>
            <div className="dc-banner">You are on <strong>Free (Beta)</strong>. Billing is coming soon — no card, no charges, nothing to pay today.</div>
            <div className="dc-plans">
              {(data.plans as Any[]).map((p) => (
                <div className={`dc-card${p.id === data.plan.id ? ' dc-current' : ''}`} key={p.id}>
                  <h2>{p.name}</h2>
                  <p className="dc-price">{p.price}</p>
                  <ul className="dc-list">
                    <li>{p.mau.toLocaleString()} monthly active users</li>
                    <li>{p.apps} apps</li>
                    <li>{p.keysPerApp} API keys per app</li>
                    <li>{p.webhooksPerApp} webhooks per app</li>
                  </ul>
                  <p className="mut">{p.note}</p>
                  {p.id === data.plan.id ? <span className="tag">Current plan</span> : <span className="tag">Coming soon</span>}
                </div>
              ))}
            </div>
            <p className="mut">Auth0-style model: free while you grow, pay per monthly active user after. Naira pricing via Paystack when billing launches — one subscription for auth, email, storage and API.</p>
          </>
        )}

        {data && section === 'Settings' && (
          <div className="dc-card">
            <h2>Profile</h2>
            <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act({ action: 'update_profile', name: f.get('name') }); }}>
              <label>Display name<input name="name" defaultValue={data.profile?.name || data.user?.name || ''} /></label>
              <label>Email<input value={data.user?.email || ''} disabled /></label>
              <label>Dex subject<input value={data.user?.sub || ''} disabled /></label>
              <button className="btn pri" disabled={busy}>Save</button>
            </form>
            <h2 style={{ marginTop: 32 }}>Security</h2>
            <p className="mut">Password, passkeys, recovery codes and sessions live in your Dex account.</p>
            <a className="btn" href="https://adith-id.onrender.com/account" target="_blank" rel="noreferrer">Open Dex account settings</a>
          </div>
        )}
      </main>
    </div>
  );
}
