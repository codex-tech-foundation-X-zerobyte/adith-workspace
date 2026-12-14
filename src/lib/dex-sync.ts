import { adminClient } from './supabase/admin';

// Server-only: keeps Dex's client registry in step with console apps.
// On create/update/enable/disable/rotate the console upserts the app into Dex;
// on delete it removes it. Never throws into the request path: a Dex outage
// (or the endpoint not being live yet) degrades the app to 'pending' with the
// error stored, and the console offers a retry. App creation still succeeds.
//
// Contract with Dex:
//   POST   {DEX}/api/service/clients/upsert        Bearer DEX_CONSOLE_SYNC_SECRET
//   DELETE {DEX}/api/service/clients/<console_app_id>
// The client_secret_hash sent is the stored lowercase-hex SHA-256 of the
// plaintext secret — the plaintext never leaves the console.

type Db = ReturnType<typeof adminClient>;
export type DexSyncResult = { status: 'synced' | 'pending' | 'failed'; error: string | null };

const TIMEOUT_MS = 8000;

function dexBase(): string {
  return (
    process.env.DEX_SERVICE_URL ||
    process.env.DEX_ISSUER_URL ||
    process.env.NEXT_PUBLIC_ADITH_ID_ISSUER ||
    'https://adith-id.onrender.com'
  ).replace(/\/$/, '');
}

function syncSecret(): string {
  return process.env.DEX_CONSOLE_SYNC_SECRET || '';
}

// Transient problems (Dex down, cold start, endpoint not live yet, 5xx) stay
// 'pending' so they read as "will retry", not a hard failure. A 4xx from Dex
// means the payload/secret was rejected — that is 'failed' until fixed.
function classify(status: number | null): 'pending' | 'failed' {
  if (status === null || status === 404 || status === 408 || status === 429 || status >= 500) return 'pending';
  return 'failed';
}

async function record(db: Db, appId: string, result: DexSyncResult): Promise<DexSyncResult> {
  try {
    await db.from('dev_apps').update({
      dex_sync_status: result.status,
      dex_sync_error: result.error,
      dex_synced_at: result.status === 'synced' ? new Date().toISOString() : undefined,
    }).eq('id', appId);
  } catch { /* status bookkeeping is best-effort; never break the request */ }
  return result;
}

export async function syncAppToDex(db: Db, appId: string): Promise<DexSyncResult> {
  const secret = syncSecret();
  if (!secret) {
    return record(db, appId, { status: 'pending', error: 'Dex sync is not configured on the server yet (DEX_CONSOLE_SYNC_SECRET missing).' });
  }
  const { data: app } = await db.from('dev_apps').select('*').eq('id', appId).maybeSingle();
  if (!app) return { status: 'failed', error: 'App not found.' };
  const { data: owner } = await db.from('dev_profiles').select('email').eq('dex_sub', app.owner_sub).maybeSingle();
  try {
    const res = await fetch(`${dexBase()}/api/service/clients/upsert`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        console_app_id: app.id,
        client_id: app.client_id,
        client_secret_hash: String(app.client_secret_hash).toLowerCase(),
        name: app.name,
        logo_url: app.logo_url ?? null,
        homepage_url: app.homepage_url ?? null,
        redirect_uris: app.redirect_urls ?? [],
        enabled: app.status === 'active',
        owner_subject: app.owner_sub,
        owner_email: owner?.email ?? null,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'manual',
    });
    if (res.ok) return record(db, appId, { status: 'synced', error: null });
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    return record(db, appId, {
      status: classify(res.status),
      error: `Dex returned ${res.status}${detail ? `: ${detail}` : ''}`,
    });
  } catch (e) {
    const msg = e instanceof Error ? (e.name === 'TimeoutError' || e.name === 'AbortError' ? 'Dex did not respond in time (it may be waking up).' : e.message) : 'Dex unreachable.';
    return record(db, appId, { status: 'pending', error: msg });
  }
}

// Idempotent on the Dex side. Returns the outcome for audit logging; callers
// delete the local row regardless so a Dex outage cannot trap an app forever.
export async function deleteAppFromDex(consoleAppId: string): Promise<{ ok: boolean; error: string | null }> {
  const secret = syncSecret();
  if (!secret) return { ok: false, error: 'DEX_CONSOLE_SYNC_SECRET missing' };
  try {
    const res = await fetch(`${dexBase()}/api/service/clients/${encodeURIComponent(consoleAppId)}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'manual',
    });
    if (res.ok || res.status === 404) return { ok: true, error: null };
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    return { ok: false, error: `Dex returned ${res.status}${detail ? `: ${detail}` : ''}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Dex unreachable.' };
  }
}
