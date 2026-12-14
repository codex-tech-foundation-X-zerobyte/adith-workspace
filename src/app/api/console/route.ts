import { createHmac } from 'node:crypto';
import { adminClient } from '@/lib/supabase/admin';
import {
  PLANS, WEBHOOK_EVENTS, accessibleOwners, audit, fail, json, planFor,
  randomSecret, requireDeveloper, sha256, signPayload, type DevUser,
} from '@/lib/console-server';
import { deleteAppFromDex, syncAppToDex } from '@/lib/dex-sync';

export const dynamic = 'force-dynamic';

// ADITH developer console API (beta). One endpoint, action-based.
// Every request carries a Dex ID token; ownership/team role checked per action.

type Db = ReturnType<typeof adminClient>;

async function roleFor(db: Db, user: DevUser, ownerSub: string) {
  const owners = await accessibleOwners(user);
  return owners.find((o) => o.ownerSub === ownerSub)?.role ?? null;
}
const canWrite = (role: string | null) => role === 'owner' || role === 'admin' || role === 'developer';
const canAdmin = (role: string | null) => role === 'owner' || role === 'admin';

async function appFor(db: Db, user: DevUser, appId: string) {
  const { data: app } = await db.from('dev_apps').select('*').eq('id', appId).maybeSingle();
  if (!app) throw new Error('App not found.');
  const role = await roleFor(db, user, app.owner_sub);
  if (!role) throw new Error('You do not have access to this app.');
  return { app, role };
}

async function bootstrap(user: DevUser) {
  const db = adminClient();
  const owners = await accessibleOwners(user);
  const ownerSubs = owners.map((o) => o.ownerSub);
  const { data: profile } = await db.from('dev_profiles').select('*').eq('dex_sub', user.sub).maybeSingle();
  const { data: apps } = await db.from('dev_apps')
    .select('id,owner_sub,name,description,logo_url,homepage_url,redirect_urls,client_id,status,dex_sync_status,dex_sync_error,dex_synced_at,created_at')
    .in('owner_sub', ownerSubs).order('created_at', { ascending: false });
  const appIds = (apps ?? []).map((a) => a.id);
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const [{ data: keys }, { data: hooks }, { data: deliveries }, { data: usage }, { data: team }, { data: log }] = await Promise.all([
    appIds.length ? db.from('dev_api_keys').select('id,app_id,name,environment,key_prefix,scopes,status,last_used_at,created_at').in('app_id', appIds).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
    appIds.length ? db.from('dev_webhooks').select('id,app_id,url,events,secret_prefix,status,created_at').in('app_id', appIds).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
    appIds.length ? db.from('dev_webhook_deliveries').select('id,webhook_id,app_id,event,status_code,ok,error,attempts,created_at').in('app_id', appIds).order('created_at', { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
    appIds.length ? db.from('dev_usage_events').select('id,app_id,event,user_ref,environment,created_at').in('app_id', appIds).gte('created_at', new Date(Date.now() - 90 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(2000) : Promise.resolve({ data: [] }),
    db.from('dev_team_members').select('id,owner_sub,email,role,status,created_at').in('owner_sub', ownerSubs).order('created_at', { ascending: false }),
    db.from('dev_audit_log').select('id,action,detail,created_at').in('owner_sub', ownerSubs).order('created_at', { ascending: false }).limit(50),
  ]);
  // MAU: distinct user_ref with a sign-in event this calendar month.
  const mauUsers = new Set<string>();
  const mauByDay: Record<string, Set<string>> = {};
  for (const e of usage ?? []) {
    if (!e.user_ref || !String(e.event).includes('signed_in')) continue;
    const day = String(e.created_at).slice(0, 10);
    (mauByDay[day] ??= new Set()).add(`${e.app_id}:${e.user_ref}`);
    if (new Date(e.created_at) >= monthStart) mauUsers.add(`${e.app_id}:${e.user_ref}`);
  }
  const plan = planFor(profile?.plan ?? 'free_beta');
  return {
    user, profile, plan, plans: PLANS, owners,
    apps: apps ?? [], keys: keys ?? [], webhooks: hooks ?? [], deliveries: deliveries ?? [],
    usage: (usage ?? []).slice(0, 100), team: team ?? [], audit: log ?? [],
    mau: mauUsers.size,
    mauSeries: Object.entries(mauByDay).sort().slice(-30).map(([day, s]) => ({ day, users: s.size })),
    webhookEvents: WEBHOOK_EVENTS,
    beta: true,
  };
}

async function deliver(db: Db, hook: { id: string; app_id: string; url: string }, secret: string, event: string, payload: unknown, existingId?: string) {
  const body = JSON.stringify({ event, data: payload, sent_at: new Date().toISOString() });
  let statusCode: number | null = null, ok = false, error: string | null = null;
  try {
    const res = await fetch(hook.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-adith-event': event, 'x-adith-signature': `sha256=${signPayload(secret, body)}` },
      body, signal: AbortSignal.timeout(10000), redirect: 'manual',
    });
    statusCode = res.status; ok = res.status >= 200 && res.status < 300;
    if (!ok) error = `Endpoint returned ${res.status}`;
  } catch (e) { error = e instanceof Error ? e.message : 'Delivery failed'; }
  if (existingId) {
    const { data } = await db.from('dev_webhook_deliveries').select('attempts').eq('id', existingId).maybeSingle();
    await db.from('dev_webhook_deliveries').update({ status_code: statusCode, ok, error, attempts: (data?.attempts ?? 1) + 1 }).eq('id', existingId);
    return { id: existingId, ok, statusCode, error };
  }
  const { data } = await db.from('dev_webhook_deliveries')
    .insert({ webhook_id: hook.id, app_id: hook.app_id, event, payload: payload as object, status_code: statusCode, ok, error })
    .select('id').single();
  return { id: data?.id, ok, statusCode, error };
}

// Webhook signing secret is derived server-side (HMAC of webhook id with a
// server-only key) so deliveries can be signed without storing it in plain
// text; only its SHA-256 hash is kept in the database.
const webhookSecret = (id: string) =>
  'whsec_' + createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || 'adith-beta').update(`webhook:${id}`).digest('base64url');

export async function GET(req: Request) {
  try { return json(await bootstrap(await requireDeveloper(req))); }
  catch (e) { return fail(e, 401); }
}

export async function POST(req: Request) {
  try {
    const user = await requireDeveloper(req);
    const db = adminClient();
    const b = await req.json().catch(() => ({})) as Record<string, unknown>;
    const action = String(b.action ?? '');
    const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

    if (action === 'create_app') {
      const name = str('name');
      if (name.length < 2) throw new Error('Give the app a name (2+ characters).');
      const { data: profile } = await db.from('dev_profiles').select('plan').eq('dex_sub', user.sub).maybeSingle();
      const plan = planFor(profile?.plan ?? 'free_beta');
      const { count } = await db.from('dev_apps').select('id', { count: 'exact', head: true }).eq('owner_sub', user.sub);
      if ((count ?? 0) >= plan.apps) throw new Error(`Free Beta allows ${plan.apps} apps. Billing with higher limits is coming soon.`);
      const clientId = `adith_${randomSecret('', 12).toLowerCase()}`;
      const clientSecret = randomSecret('adith_secret_');
      const redirects = str('redirect_urls').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      for (const u of redirects) { const p = new URL(u); if (p.protocol !== 'https:' && p.hostname !== 'localhost') throw new Error('Redirect URLs must use https (localhost allowed for testing).'); }
      const { data: app, error } = await db.from('dev_apps').insert({
        owner_sub: user.sub, name, description: str('description') || null,
        logo_url: str('logo_url') || null, homepage_url: str('homepage_url') || null,
        redirect_urls: redirects, client_id: clientId, client_secret_hash: sha256(clientSecret),
      }).select('id,name,client_id').single();
      if (error) throw new Error(error.message);
      const dex = await syncAppToDex(db, app.id);
      await audit(user.sub, user.sub, 'app.created', `${name} (dex ${dex.status})`);
      return json({ app, client_secret: clientSecret, dex_sync: dex, note: dex.status === 'synced'
        ? 'Copy the client secret now. It is shown once and stored hashed. Your app is registered with Dex and ready for Sign in with Dex.'
        : 'Copy the client secret now. It is shown once and stored hashed. Dex registration is pending — use Retry sync on the app card.' });
    }

    if (action === 'update_app' || action === 'rotate_client_secret' || action === 'delete_app' || action === 'retry_dex_sync') {
      const { app, role } = await appFor(db, user, str('app_id'));
      if (action === 'retry_dex_sync') {
        if (!canAdmin(role)) throw new Error('Only owners and admins can retry Dex sync.');
        const dex = await syncAppToDex(db, app.id);
        await audit(user.sub, app.owner_sub, 'app.dex_sync_retried', `${app.name} (${dex.status})`);
        return json({ ok: dex.status === 'synced', dex_sync: dex, note: dex.status === 'synced'
          ? `${app.name} is registered with Dex.`
          : `Dex sync still ${dex.status}: ${dex.error ?? 'unknown error'}` });
      }
      if (!canWrite(role)) throw new Error('Your role cannot change apps.');
      if (action === 'delete_app') {
        if (!canAdmin(role)) throw new Error('Only owners and admins can delete apps.');
        const dex = await deleteAppFromDex(app.id);
        await db.from('dev_apps').delete().eq('id', app.id);
        await audit(user.sub, app.owner_sub, 'app.deleted', dex.ok ? app.name : `${app.name} (Dex delete failed: ${dex.error})`);
        return json({ ok: true, dex_delete: dex, note: dex.ok ? undefined : 'App deleted here, but Dex could not be reached to remove its client. It will be cleaned up on the Dex side.' });
      }
      if (action === 'rotate_client_secret') {
        const clientSecret = randomSecret('adith_secret_');
        await db.from('dev_apps').update({ client_secret_hash: sha256(clientSecret), dex_sync_status: 'pending', updated_at: new Date().toISOString() }).eq('id', app.id);
        const dex = await syncAppToDex(db, app.id);
        await audit(user.sub, app.owner_sub, 'app.secret_rotated', `${app.name} (dex ${dex.status})`);
        return json({ client_secret: clientSecret, dex_sync: dex, note: dex.status === 'synced'
          ? 'Copy the new client secret now. The old one no longer works, including at Dex.'
          : 'Copy the new client secret now. Dex sync is pending — the new secret works at Dex once sync succeeds (Retry sync on the app card).' });
      }
      const redirects = str('redirect_urls').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      for (const u of redirects) { const p = new URL(u); if (p.protocol !== 'https:' && p.hostname !== 'localhost') throw new Error('Redirect URLs must use https (localhost allowed for testing).'); }
      const { error } = await db.from('dev_apps').update({
        name: str('name') || app.name, description: str('description') || null,
        logo_url: str('logo_url') || null, homepage_url: str('homepage_url') || null,
        redirect_urls: redirects, status: str('status') === 'disabled' ? 'disabled' : 'active',
        updated_at: new Date().toISOString(),
      }).eq('id', app.id);
      if (error) throw new Error(error.message);
      const dex = await syncAppToDex(db, app.id);
      await audit(user.sub, app.owner_sub, 'app.updated', `${app.name} (dex ${dex.status})`);
      return json({ ok: true, dex_sync: dex, note: dex.status === 'synced' ? undefined : `Saved. Dex sync ${dex.status}: ${dex.error ?? 'unknown error'}` });
    }

    if (action === 'backfill_dex_sync') {
      // Sync every app this developer owns/admins that is not yet synced
      // (e.g. apps created before auto-registration existed).
      const owners = (await accessibleOwners(user)).filter((o) => canAdmin(o.role));
      const { data: pending } = await db.from('dev_apps').select('id,name,owner_sub')
        .in('owner_sub', owners.map((o) => o.ownerSub)).neq('dex_sync_status', 'synced').limit(50);
      const results = [];
      for (const a of pending ?? []) results.push({ id: a.id, name: a.name, ...(await syncAppToDex(db, a.id)) });
      const synced = results.filter((r) => r.status === 'synced').length;
      await audit(user.sub, user.sub, 'app.dex_sync_backfill', `${synced}/${results.length} synced`);
      return json({ ok: true, results, note: results.length === 0 ? 'All your apps are already registered with Dex.' : `Dex sync: ${synced} of ${results.length} app(s) synced.` });
    }

    if (action === 'create_key' || action === 'revoke_key') {
      if (action === 'revoke_key') {
        const { data: key } = await db.from('dev_api_keys').select('id,app_id,name').eq('id', str('key_id')).maybeSingle();
        if (!key) throw new Error('Key not found.');
        const { app, role } = await appFor(db, user, key.app_id);
        if (!canWrite(role)) throw new Error('Your role cannot revoke keys.');
        await db.from('dev_api_keys').update({ status: 'revoked', revoked_at: new Date().toISOString() }).eq('id', key.id);
        await audit(user.sub, app.owner_sub, 'key.revoked', `${app.name} / ${key.name}`);
        return json({ ok: true });
      }
      const { app, role } = await appFor(db, user, str('app_id'));
      if (!canWrite(role)) throw new Error('Your role cannot create keys.');
      const env = str('environment') === 'live' ? 'live' : 'test';
      const plain = randomSecret(`adith_${env}_`);
      const { data: key, error } = await db.from('dev_api_keys').insert({
        app_id: app.id, name: str('name') || `${env} key`, environment: env,
        key_prefix: plain.slice(0, 16), key_hash: sha256(plain),
        scopes: Array.isArray(b.scopes) && b.scopes.length ? (b.scopes as string[]) : ['events:write', 'usage:read'],
      }).select('id,name,environment,key_prefix').single();
      if (error) throw new Error(error.message);
      await audit(user.sub, app.owner_sub, 'key.created', `${app.name} / ${key.name} (${env})`);
      return json({ key, api_key: plain, note: 'Copy this API key now. It is shown once and stored hashed.' });
    }

    if (action === 'create_webhook' || action === 'delete_webhook' || action === 'test_webhook' || action === 'retry_delivery') {
      if (action === 'create_webhook') {
        const { app, role } = await appFor(db, user, str('app_id'));
        if (!canWrite(role)) throw new Error('Your role cannot create webhooks.');
        const url = new URL(str('url'));
        if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('Webhook URL must use https (localhost allowed for testing).');
        const events = Array.isArray(b.events) ? (b.events as string[]).filter((e) => (WEBHOOK_EVENTS as readonly string[]).includes(e)) : ['ping'];
        const { data: hook, error } = await db.from('dev_webhooks').insert({
          app_id: app.id, url: url.toString(), events: events.length ? events : ['ping'],
          secret_hash: 'pending', secret_prefix: 'whsec_',
        }).select('id,url,events').single();
        if (error) throw new Error(error.message);
        const secret = webhookSecret(hook.id);
        await db.from('dev_webhooks').update({ secret_hash: sha256(secret), secret_prefix: secret.slice(0, 12) }).eq('id', hook.id);
        await audit(user.sub, app.owner_sub, 'webhook.created', url.hostname);
        return json({ webhook: hook, signing_secret: secret, note: 'Copy the signing secret now. Verify x-adith-signature (HMAC SHA-256 of the raw body).' });
      }
      const hookId = str('webhook_id');
      let hook: { id: string; app_id: string; url: string } | null = null;
      let deliveryId: string | undefined;
      if (action === 'retry_delivery') {
        const { data: d } = await db.from('dev_webhook_deliveries').select('*').eq('id', str('delivery_id')).maybeSingle();
        if (!d) throw new Error('Delivery not found.');
        deliveryId = d.id;
        const { data: h } = await db.from('dev_webhooks').select('id,app_id,url').eq('id', d.webhook_id).maybeSingle();
        hook = h;
        if (!hook) throw new Error('Webhook no longer exists.');
        const { role } = await appFor(db, user, hook.app_id);
        if (!canWrite(role)) throw new Error('Your role cannot retry deliveries.');
        const result = await deliver(db, hook, webhookSecret(hook.id), d.event, d.payload, deliveryId);
        return json({ delivery: result });
      }
      const { data: h } = await db.from('dev_webhooks').select('id,app_id,url').eq('id', hookId).maybeSingle();
      hook = h;
      if (!hook) throw new Error('Webhook not found.');
      const { app, role } = await appFor(db, user, hook.app_id);
      if (!canWrite(role)) throw new Error('Your role cannot manage webhooks.');
      if (action === 'delete_webhook') {
        await db.from('dev_webhooks').delete().eq('id', hook.id);
        await audit(user.sub, app.owner_sub, 'webhook.deleted', hook.url);
        return json({ ok: true });
      }
      const result = await deliver(db, hook, webhookSecret(hook.id), 'ping', { message: 'ADITH webhook test ping', app: app.name });
      await audit(user.sub, app.owner_sub, 'webhook.tested', hook.url);
      return json({ delivery: result });
    }

    if (action === 'invite_member' || action === 'remove_member' || action === 'update_member_role') {
      if (action === 'invite_member') {
        const email = str('email').toLowerCase();
        if (!/^[^@\s]+@[^@\s]+[.][^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
        if (email === user.email?.toLowerCase()) throw new Error('That is your own email.');
        const role = ['admin', 'developer', 'viewer'].includes(str('role')) ? str('role') : 'developer';
        const { error } = await db.from('dev_team_members').upsert(
          { owner_sub: user.sub, email, role, status: 'invited' }, { onConflict: 'owner_sub,email' });
        if (error) throw new Error(error.message);
        await audit(user.sub, user.sub, 'team.invited', `${email} (${role})`);
        return json({ ok: true, note: 'Invite saved. They get access when they sign in to the console with Dex using that email. Email sending is not switched on in beta.' });
      }
      const { data: member } = await db.from('dev_team_members').select('*').eq('id', str('member_id')).maybeSingle();
      if (!member) throw new Error('Team member not found.');
      const role = await roleFor(db, user, member.owner_sub);
      if (!canAdmin(role)) throw new Error('Only owners and admins can manage the team.');
      if (action === 'remove_member') await db.from('dev_team_members').delete().eq('id', member.id);
      else await db.from('dev_team_members').update({ role: ['admin', 'developer', 'viewer'].includes(str('role')) ? str('role') : member.role }).eq('id', member.id);
      await audit(user.sub, member.owner_sub, action === 'remove_member' ? 'team.removed' : 'team.role_updated', member.email);
      return json({ ok: true });
    }

    if (action === 'update_profile') {
      await db.from('dev_profiles').update({ name: str('name') || null }).eq('dex_sub', user.sub);
      return json({ ok: true });
    }

    throw new Error('Unknown action.');
  } catch (e) { return fail(e); }
}
