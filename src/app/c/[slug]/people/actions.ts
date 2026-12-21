'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f-]{36}$/i;

// Company owner/admin grants a named co-founder read+write in this company,
// or revokes it. The database re-checks that the caller is this company's
// own admin; a grant can never be self-issued.
export async function grantWrite(slug: string, companyId: string, userId: string) {
  if (!uuid.test(companyId) || !uuid.test(userId)) redirect(`/c/${slug}/people?error=1`);
  const { error } = await (await createClient()).rpc('grant_company_write', { p_company: companyId, p_user: userId });
  revalidatePath(`/c/${slug}/people`);
  redirect(`/c/${slug}/people?${error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 200))}` : 'granted=1'}`);
}
export async function revokeWrite(slug: string, companyId: string, userId: string) {
  if (!uuid.test(companyId) || !uuid.test(userId)) redirect(`/c/${slug}/people?error=1`);
  const { error } = await (await createClient()).rpc('revoke_company_write', { p_company: companyId, p_user: userId });
  revalidatePath(`/c/${slug}/people`);
  redirect(`/c/${slug}/people?${error ? `error=1&msg=${encodeURIComponent(error.message.slice(0, 200))}` : 'revoked=1'}`);
}
