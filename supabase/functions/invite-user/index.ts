// Invite a person into a company. Only HQ or that company's admin may call it.
// New person: Supabase sends the invite email. Person who already has an account: they are added to the company and told to sign in.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const ROLES = ['company_admin', 'manager', 'member', 'client', 'vendor'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await caller.auth.getUser();
  if (!u.user) return json({ error: 'You are not signed in.', code: 'auth' }, 401);

  const { email: rawEmail, company_id, department_id = null, role, redirect_to } = await req.json().catch(() => ({}));
  const email = String(rawEmail ?? '').trim().toLowerCase();
  if (!email || !company_id || !ROLES.includes(role)) return json({ error: 'An email, a company and a valid role are required.', code: 'input' }, 400);

  // the caller's own permission is checked with the same database rule the policies use
  const { data: ok } = await caller.rpc('is_company_admin', { cid: company_id });
  if (!ok) return json({ error: 'You are not allowed to invite people to this company.', code: 'forbidden' }, 403);

  const admin = createClient(url, Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // where the invite link lands; must also be listed under Authentication > URL Configuration > Redirect URLs
  const redirectTo = typeof redirect_to === 'string' && /^https?:\/\//.test(redirect_to) ? redirect_to : undefined;

  let userId: string | undefined, existing = false;
  const invited = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (invited.error) {
    const m = invited.error.message.toLowerCase();
    if (!(invited.error.status === 422 || m.includes('already') || m.includes('registered'))) return json({ error: `The invite email could not be sent: ${invited.error.message}`, code: 'email' }, 400);
    // this person already has an account: find them and just give them access
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      userId = data?.users.find((x) => x.email?.toLowerCase() === email)?.id;
      if (!data?.users.length || data.users.length < 200) break;
    }
    if (!userId) return json({ error: 'That email already has an account, but it could not be found.', code: 'lookup' }, 400);
    existing = true;
  } else userId = invited.data.user?.id;
  if (!userId) return json({ error: 'The invite did not return a person.', code: 'invite' }, 400);

  const { error } = await admin.from('memberships').insert({ user_id: userId, company_id, department_id, role });
  if (error) return json({ error: error.code === '23505' ? 'That person already has access to this company.' : error.message, code: error.code === '23505' ? 'member' : 'db' }, 400);
  await caller.rpc('log_event', { p_action: 'user.invited', p_target_type: 'user', p_target_id: userId, p_company: company_id, p_meta: { email, role, existing } });
  return json({ ok: true, existing });
});
