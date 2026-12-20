'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const ROLES = ['company_admin', 'manager', 'member', 'client', 'vendor'];
const uuid = /^[0-9a-f-]{36}$/i;

// Change or remove one company membership. The database decides who may; group-level roles are not touched here.
export async function changeRole(userId: string, membershipId: string, formData: FormData) {
  const role = String(formData.get('role') ?? '');
  if (!uuid.test(membershipId) || !uuid.test(userId) || !ROLES.includes(role)) redirect('/hq/access?error=1');
  const { error } = await (await createClient()).from('memberships').update({ role }).eq('id', membershipId).in('role', ROLES);
  revalidatePath('/hq/access'); redirect(`/hq/access?u=${userId}${error ? '&error=1' : '&saved=1'}`);
}

export async function removeMembership(userId: string, membershipId: string) {
  if (!uuid.test(membershipId) || !uuid.test(userId)) redirect('/hq/access?error=1');
  const { error } = await (await createClient()).from('memberships').delete().eq('id', membershipId).in('role', ROLES);
  revalidatePath('/hq/access'); redirect(`/hq/access?u=${userId}${error ? '&error=1' : '&removed=1'}`);
}

// HQ access toggle (co-founders): group_admin = HQ + all companies, never
// group_owner. Database policy 0047 lets only the group owner grant/revoke it.
export async function grantHq(userId: string) {
  if (!uuid.test(userId)) redirect('/hq/access?error=1');
  const { error } = await (await createClient()).from('memberships').insert({ user_id: userId, company_id: null, department_id: null, role: 'group_admin' });
  revalidatePath('/hq/access'); redirect(`/hq/access?u=${userId}${error && error.code !== '23505' ? '&error=1' : '&saved=1'}`);
}
export async function revokeHq(userId: string, membershipId: string) {
  if (!uuid.test(userId) || !uuid.test(membershipId)) redirect('/hq/access?error=1');
  const { error } = await (await createClient()).from('memberships').delete().eq('id', membershipId).eq('role', 'group_admin').is('company_id', null);
  revalidatePath('/hq/access'); redirect(`/hq/access?u=${userId}${error ? '&error=1' : '&removed=1'}`);
}
