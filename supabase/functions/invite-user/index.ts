// Invite a person into a company — exact CodexTech platform method.
// Admin creates the account (confirmed, random password nobody knows), membership
// and profile are set up first, then a direct set-password link is generated and
// returned to the admin immediately to copy and send themselves. No email is
// sent or waited for. The link is a single-use Supabase recovery token.
// Only HQ or that company's admin may call it. Existing account: access is added
// and they sign in as usual (Forgot password if they need a new one).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const ROLES = ['company_admin', 'manager', 'member', 'client', 'vendor'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await caller.auth.getUser();
  if (!u.user) return json({ error: 'You are not signed in.', code: 'auth' }, 401);

  const { email: rawEmail, company_id, department_id = null, role, redirect_to, full_name = '', job_title = '', hq_access = false } = await req.json().catch(() => ({}));
  const email = String(rawEmail ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !company_id || !ROLES.includes(role))
    return json({ error: 'A valid email, a company and a valid role are required.', code: 'input' }, 400);

  const { data: ok } = await caller.rpc('is_company_admin', { cid: company_id });
  if (!ok) return json({ error: 'You are not allowed to invite people to this company.', code: 'forbidden' }, 403);

  const admin = createClient(url, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  if (role === 'company_admin') {
    const { data: hq } = await caller.rpc('is_hq');
    if (!hq) return json({ error: 'Only HQ can invite a company admin. Invite them as manager or member.', code: 'admin_forbidden' }, 403);
  }
  // HQ access = co-founder: group_admin (HQ + every company via is_hq) plus
  // company_admin of their own main company. Never group_owner, and only the
  // group owner may grant it — a company/HQ admin cannot escalate anyone.
  if (hq_access) {
    if (role !== 'company_admin') return json({ error: 'HQ access is for co-founders: choose their own company and the Company admin role.', code: 'hq_role' }, 400);
    const { data: owner } = await admin.from('memberships').select('id').eq('user_id', u.user.id).is('company_id', null).eq('role', 'group_owner').maybeSingle();
    if (!owner) return json({ error: 'Only the group owner can grant HQ access.', code: 'hq_forbidden' }, 403);
  }
  if (department_id) {
    const { data: dept } = await admin.from('departments').select('id').eq('id', department_id).eq('company_id', company_id).maybeSingle();
    if (!dept) return json({ error: 'That department is not in this company.', code: 'department' }, 400);
  }
  const redirectTo = typeof redirect_to === 'string' && /^https?:\/\//.test(redirect_to) ? redirect_to : undefined;

  // Create the account like CodexTech create-worker: confirmed, random password
  // that is never shown or stored. The recovery email below is how they get in.
  let userId: string | undefined, existing = false;
  const temp = crypto.randomUUID() + crypto.randomUUID();
  const created = await admin.auth.admin.createUser({ email, password: temp, email_confirm: true, user_metadata: { full_name: String(full_name).trim() || undefined } });
  if (created.error) {
    const m = created.error.message.toLowerCase();
    if (!(created.error.status === 422 || m.includes('already') || m.includes('registered')))
      return json({ error: `The account could not be created: ${created.error.message}`, code: 'create' }, 400);
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      userId = data?.users.find((x) => x.email?.toLowerCase() === email)?.id;
      if (!data?.users.length || data.users.length < 200) break;
    }
    if (!userId) return json({ error: 'That email already has an account, but it could not be found.', code: 'lookup' }, 400);
    existing = true;
  } else userId = created.data.user?.id;
  if (!userId) return json({ error: 'The invite did not return a person.', code: 'invite' }, 400);

  const { data: mem, error } = await admin.from('memberships').insert({ user_id: userId, company_id, department_id, role }).select('id').single();
  if (error && error.code !== '23505') return json({ error: error.message, code: 'db' }, 400);
  if (hq_access) {
    const { error: hqError } = await admin.from('memberships').insert({ user_id: userId, company_id: null, department_id: null, role: 'group_admin' });
    if (hqError && hqError.code !== '23505') return json({ error: `Company access is ready, but HQ access failed: ${hqError.message}`, code: 'hq_db' }, 400);
  }
  const profile: Record<string, string> = {};
  if (String(full_name).trim()) profile.full_name = String(full_name).trim().slice(0, 120);
  if (String(job_title).trim()) profile.job_title = String(job_title).trim().slice(0, 120);
  if (Object.keys(profile).length) await admin.from('profiles').update(profile).eq('id', userId);
  if (department_id && mem?.id) await admin.from('membership_departments').insert({ membership_id: mem.id, department_id, is_primary: true });

  // Direct set-password link, generated now and shown to the admin to copy.
  // generateLink does NOT send any email. Single-use recovery token; expiry is
  // the project's auth email-link expiry. Never log the link.
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
  const setPasswordLink = linkData?.properties?.action_link;
  await caller.rpc('log_event', { p_action: 'user.invited', p_target_type: 'user', p_target_id: userId, p_company: company_id, p_meta: { email, role, hq_access: !!hq_access, existing, link_generated: !!setPasswordLink } });
  if (linkError || !setPasswordLink) return json({ ok: true, existing, warning: `Access is ready, but the set-password link could not be generated (${linkError?.message ?? 'no link returned'}). Invite again to get a fresh link.` });
  return json({ ok: true, existing, email, set_password_link: setPasswordLink });
});
