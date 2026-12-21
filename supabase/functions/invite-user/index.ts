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
  const body = await req.json().catch(() => ({}));

  // Batch E: an MCP token may invite too. The database authorises it
  // (mcp_invite_authorize: token, tool switch, autonomy, role, company
  // scope, Batch B invite rules) before anything is created. Only the
  // invite itself is available this way, never password resets.
  const mcpToken = req.headers.get('x-adith-mcp-token') ?? '';
  let mcpHash = '', mcpUid = '';
  if (mcpToken) {
    if (body.action) return json({ error: 'That action is not available through MCP.', code: 'forbidden' }, 403);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mcpToken));
    mcpHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const svc = createClient(url, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: uid, error: authErr } = await svc.rpc('mcp_invite_authorize', {
      p_hash: mcpHash, p_company: String(body.company_id ?? ''), p_role: String(body.role ?? ''),
      p_hq_access: !!body.hq_access });
    if (authErr || !uid) return json({ error: authErr?.message ?? 'This token cannot invite people.', code: 'forbidden' }, 403);
    mcpUid = String(uid);
  }
  const { data: u } = mcpUid ? { data: { user: { id: mcpUid } } } : await caller.auth.getUser();
  if (!u.user) return json({ error: 'You are not signed in.', code: 'auth' }, 401);
  const { email: rawEmail, company_id, department_id = null, role, redirect_to, full_name = '', job_title = '', hq_access = false, department_admin = false } = body;

  // Batch C: admin password reset / resend invite. Same direct
  // set-password link as an invite, for an existing member, generated now
  // and handed to the admin to send. The database rule decides who may:
  // group owner, or a real admin of the member's company
  // (can_reset_password_for, migration 0056). A read-only co-founder
  // cannot reset another company's people.
  if (body.action === 'reset_link') {
    const target = String(body.user_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(target)) return json({ error: 'That person could not be found.', code: 'input' }, 400);
    const { data: allowed } = await caller.rpc('can_reset_password_for', { target });
    if (!allowed) return json({ error: 'Only the group owner or this person\'s own company admin can generate a reset link for them.', code: 'forbidden' }, 403);
    const admin0 = createClient(url, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: prof } = await admin0.from('profiles').select('email').eq('id', target).maybeSingle();
    const email0 = prof?.email?.toLowerCase();
    if (!email0) return json({ error: 'That person has no email on their profile, so no link can be generated.', code: 'no_email' }, 400);
    const redirectTo0 = typeof redirect_to === 'string' && /^https?:\/\//.test(redirect_to) ? redirect_to : undefined;
    const { data: linkData, error: linkError } = await admin0.auth.admin.generateLink({ type: 'recovery', email: email0, options: { redirectTo: redirectTo0 } });
    const link = linkData?.properties?.action_link;
    const [{ data: widRow }, { data: cidRow }] = await Promise.all([
      admin0.from('worker_ids').select('worker_id').eq('user_id', target).maybeSingle(),
      admin0.from('client_ids').select('client_id').eq('user_id', target).maybeSingle(),
    ]);
    await caller.rpc('log_event', { p_action: 'user.password_reset_link', p_target_type: 'user', p_target_id: target, p_company: null, p_meta: { link_generated: !!link } });
    if (linkError || !link) return json({ error: `The reset link could not be generated (${linkError?.message ?? 'no link returned'}). Try again.`, code: 'link' }, 400);
    return json({ ok: true, email: email0, worker_id: cidRow ? null : widRow?.worker_id ?? null, client_id: cidRow?.client_id ?? null, set_password_link: link, expires_hours: 24 });
  }
  const email = String(rawEmail ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !company_id || !ROLES.includes(role))
    return json({ error: 'A valid email, a company and a valid role are required.', code: 'input' }, 400);

  // Access model (Batch B): inviting is writing in that company. A real
  // admin of the company may invite; a co-founder with an owner read+write
  // grant may invite staff (not admins); the group owner may bootstrap a
  // company that has no admin yet (Sterling before Ekpo is set up) and may
  // invite a co-founder with HQ access. A read-only co-founder cannot.
  const admin = createClient(url, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const [{ data: realAdmin }, { data: canWrite }, { data: groupOwner }, { count: adminCount }] = await Promise.all([
    caller.rpc('is_real_company_admin', { cid: company_id }),
    caller.rpc('can_write_company', { cid: company_id }),
    caller.rpc('is_group_owner'),
    admin.from('memberships').select('id', { count: 'exact', head: true }).eq('company_id', company_id).eq('role', 'company_admin'),
  ]);
  const bootstrap = !!groupOwner && (adminCount ?? 0) === 0;
  if (!mcpUid && !realAdmin && !canWrite && !bootstrap && !(hq_access && groupOwner))
    return json({ error: 'You are read-only in this company, so you cannot invite people here. Ask the company owner to grant write access or invite them.', code: 'forbidden' }, 403);
  if (!mcpUid && role === 'company_admin' && !realAdmin && !bootstrap && !(hq_access && groupOwner))
    return json({ error: 'Only this company\'s own admin can invite a company admin. Invite them as manager or member.', code: 'admin_forbidden' }, 403);
  // HQ access = co-founder: group_admin (HQ + every company via is_hq) plus
  // company_admin of their own main company. Never group_owner, and only the
  // group owner may grant it — a company/HQ admin cannot escalate anyone.
  if (hq_access) {
    if (role !== 'company_admin') return json({ error: 'HQ access is for co-founders: choose their own company and the Company admin role.', code: 'hq_role' }, 400);
    const { data: owner } = await admin.from('memberships').select('id').eq('user_id', u.user.id).is('company_id', null).eq('role', 'group_owner').maybeSingle();
    if (!owner) return json({ error: 'Only the group owner can grant HQ access.', code: 'hq_forbidden' }, 403);
  }
  if (department_admin && !department_id)
    return json({ error: 'Choose a department to make them department admin of.', code: 'department_admin' }, 400);
  if (department_admin && !['member', 'manager', 'company_admin'].includes(role))
    return json({ error: 'Only staff (member, manager or company admin) can be department admin.', code: 'department_admin_role' }, 400);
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

  // One membership per person per company: re-inviting an existing member
  // updates their placement instead of creating a second row or silently
  // skipping the department (the old 23505 path did both, depending on dept).
  const { data: existingMem } = await admin.from('memberships').select('id, role')
    .eq('user_id', userId).eq('company_id', company_id).order('created_at').limit(1).maybeSingle();
  let mem = existingMem;
  if (!mem) {
    const ins = await admin.from('memberships').insert({ user_id: userId, company_id, department_id, role }).select('id, role').single();
    if (ins.error) return json({ error: ins.error.message, code: 'db' }, 400);
    mem = ins.data;
  }
  if (hq_access) {
    const { error: hqError } = await admin.from('memberships').insert({ user_id: userId, company_id: null, department_id: null, role: 'group_admin' });
    if (hqError && hqError.code !== '23505') return json({ error: `Company access is ready, but HQ access failed: ${hqError.message}`, code: 'hq_db' }, 400);
  }
  const profile: Record<string, string> = {};
  if (String(full_name).trim()) profile.full_name = String(full_name).trim().slice(0, 120);
  if (String(job_title).trim()) profile.job_title = String(job_title).trim().slice(0, 120);
  if (Object.keys(profile).length) await admin.from('profiles').update(profile).eq('id', userId);
  if (department_id && mem?.id) {
    // Placement + department-admin flag live before first sign-in. Inviting
    // into a department makes it primary; the admin flag is exactly what the
    // inviter ticked (moving primary demotes unless explicitly re-granted).
    await admin.from('membership_departments').update({ is_primary: false })
      .eq('membership_id', mem.id).neq('department_id', department_id);
    const { error: jErr } = await admin.from('membership_departments')
      .upsert({ membership_id: mem.id, department_id, is_primary: true, is_admin: !!department_admin },
              { onConflict: 'membership_id,department_id' });
    if (jErr) return json({ error: `Access is ready, but department placement failed: ${jErr.message}`, code: 'department_db' }, 400);
    await admin.from('memberships').update({ department_id }).eq('id', mem.id);
  }

  // Every invited worker gets their worker ID now; a client gets a client
  // ID (PREFIX-CLI-XXXXXX, Batch F) instead. The admin sends it with the
  // set-password link. Existing members keep the ID they already have.
  const { data: workerId } = role === 'client'
    ? { data: null }
    : await admin.rpc('ensure_worker_id', { p_user: userId, p_company: company_id });
  const { data: clientId } = role === 'client'
    ? await admin.rpc('ensure_client_id', { p_user: userId, p_company: company_id })
    : { data: null };

  // Direct set-password link, generated now and shown to the admin to copy.
  // It expires in 24 hours (auth mailer_otp_exp).
  // generateLink does NOT send any email. Single-use recovery token; expiry is
  // the project's auth email-link expiry. Never log the link.
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
  const setPasswordLink = linkData?.properties?.action_link;
  if (mcpUid) await admin.rpc('mcp_invite_audit', { p_hash: mcpHash, p_target: userId, p_company: company_id, p_meta: { email, role, hq_access: !!hq_access, department_id, department_admin: !!department_admin, existing, link_generated: !!setPasswordLink } });
  else await caller.rpc('log_event', { p_action: 'user.invited', p_target_type: 'user', p_target_id: userId, p_company: company_id, p_meta: { email, role, hq_access: !!hq_access, department_id, department_admin: !!department_admin, existing, link_generated: !!setPasswordLink } });
  if (linkError || !setPasswordLink) return json({ ok: true, existing, worker_id: workerId ?? null, client_id: clientId ?? null, warning: `Access is ready, but the set-password link could not be generated (${linkError?.message ?? 'no link returned'}). Invite again to get a fresh link.` });
  return json({ ok: true, existing, email, worker_id: workerId ?? null, client_id: clientId ?? null, set_password_link: setPasswordLink, expires_hours: 24 });
});
