'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getClient, newToken, sha256hex, CHALLENGE, UUID } from '@/lib/oauth';

// Goes back to the app with either a one-time code or an error. The address is checked against what the app registered, never taken on trust.
function back(uri: string, params: Record<string, string>): never {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  redirect(u.toString());
}

async function checked(formData: FormData) {
  const client = String(formData.get('client_id') ?? ''), uri = String(formData.get('redirect_uri') ?? ''), challenge = String(formData.get('code_challenge') ?? ''), state = String(formData.get('state') ?? '').slice(0, 500);
  const c = await getClient(client);
  if (!c || !c.redirects.includes(uri) || !CHALLENGE.test(challenge) || !UUID.test(client)) redirect('/oauth/authorize/error');
  return { client, uri, challenge, state };
}

export async function deny(formData: FormData) {
  const { uri, state } = await checked(formData);
  back(uri, { error: 'access_denied', state });
}

export async function approve(formData: FormData) {
  const { client, uri, challenge, state } = await checked(formData);
  const scope = formData.get('scope') === 'read_write' ? 'read_write' : 'read', company = String(formData.get('company') ?? '');
  const code = newToken('adc_');
  const { error } = await (await createClient()).rpc('oauth_issue_code', { p_client: client, p_redirect: uri, p_challenge: challenge, p_scope: scope, p_company: UUID.test(company) ? company : null, p_code_hash: sha256hex(code) });
  if (error) back(uri, { error: 'access_denied', error_description: 'This account cannot connect AI apps.', state });
  back(uri, { code, state });
}
