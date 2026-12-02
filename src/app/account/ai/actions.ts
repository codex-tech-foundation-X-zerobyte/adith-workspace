'use server';
import { createHash, randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export type CreateState = { token?: string; name?: string; scope?: string; error?: string } | null;
const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

// The token is returned once, in this response only. Only its fingerprint (a SHA-256 hash) is stored.
export async function createToken(_prev: CreateState, formData: FormData): Promise<CreateState> {
  const name = text(formData, 'name'), scope = text(formData, 'scope'), days = Number(text(formData, 'days')), company = text(formData, 'company');
  if (name.length < 2 || name.length > 60) return { error: 'Give the token a name of 2 to 60 characters, for example "My laptop assistant".' };
  if (!['read', 'read_write'].includes(scope) || ![30, 90, 365].includes(days) || (company && !/^[0-9a-f-]{36}$/i.test(company))) return { error: 'Please check the choices and try again.' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Please sign in again.' };
  const raw = `adith_${randomBytes(32).toString('base64url')}`;
  const { error } = await supabase.from('api_tokens').insert({
    user_id: user.id, name, scope, company_id: company || null, prefix: raw.slice(0, 12),
    token_hash: createHash('sha256').update(raw).digest('hex'), expires_at: new Date(Date.now() + days * 86400000).toISOString(),
  });
  if (error) return { error: error.message.includes('too many') ? 'You already have 10 active tokens. Revoke one first.' : 'Could not create the token. Only staff can connect an AI.' };
  revalidatePath('/account/ai');
  return { token: raw, name, scope };
}

export async function revokeToken(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await (await createClient()).rpc('revoke_api_token', { p_id: id });
  revalidatePath('/account/ai');
}
