'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';

const uuid = /^[0-9a-f-]{36}$/i, BACK = /^\/(hq|c\/[a-z0-9-]+)\/chat$/;
const go = (base: string, qs = ''): never => { if (!BACK.test(base)) redirect('/login'); revalidatePath(base); redirect(`${base}${qs}`); };

// Open (or find) the private thread with one person, then show it.
export async function startDirect(base: string, other: string) {
  if (!uuid.test(other)) go(base, '?error=1');
  const { data, error } = await (await createClient()).rpc('start_direct', { p_other: other });
  go(base, error || !data ? '?error=1' : `?dm=${data}`);
}

// Start a voice or video meeting from a chat, post its link there so the others can join, and go into the room.
export async function startCallFromChat(base: string, kind: 'dm' | 'ch', id: string) {
  if (!uuid.test(id) || !BACK.test(base)) go(base, '?error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  let companyId: string | null = null, title = 'Call', access: 'staff' | 'signed_in' = 'staff';
  if (kind === 'ch') {
    const { data: ch } = await supabase.from('channels').select('name, company_id').eq('id', id).maybeSingle();
    if (!ch) go(base, '?error=1');
    companyId = ch!.company_id; title = `#${ch!.name} call`;
  } else {
    // a thread between two people is not tied to one company, so the link is open to whoever is signed in and holds it (it is only shared in this private thread)
    access = 'signed_in'; title = 'Call';
    const { data: mine } = await supabase.from('memberships').select('company_id').eq('user_id', user.id).not('company_id', 'is', null).limit(1);
    companyId = mine?.[0]?.company_id ?? (await supabase.from('companies').select('id').order('name').limit(1)).data?.[0]?.id ?? null;
  }
  if (!companyId) go(base, '?error=1');
  const { data: m, error } = await supabase.from('meetings').insert({ company_id: companyId, title, starts_at: new Date().toISOString(), duration_min: 60, created_by: user.id, join_access: access }).select('room_code').single();
  if (error || !m) go(base, '?error=1');
  const link = `${await siteOrigin()}/meet/${m!.room_code}`;
  const body = `Join my call: ${link}`;
  if (kind === 'ch') await supabase.from('messages').insert({ channel_id: id, author_id: user.id, body });
  else await supabase.from('direct_messages').insert({ conversation_id: id, author_id: user.id, body });
  redirect(`/meet/${m!.room_code}`);
}

// Groups: any staff member can start one (2 to 50 people), add colleagues later, and leave. Row security and the database functions decide who may do what.
export async function createGroup(base: string, formData: FormData) {
  const title = String(formData.get('title') ?? '').trim().slice(0, 60);
  const members = formData.getAll('member').map(String).filter((m) => uuid.test(m)).slice(0, 49);
  if (title.length < 2 || members.length === 0) go(base, '?error=1');
  const { data, error } = await (await createClient()).rpc('create_group', { p_title: title, p_members: members });
  go(base, error || !data ? '?error=1' : `?dm=${data}`);
}

export async function addToGroup(base: string, conv: string, formData: FormData) {
  const user = String(formData.get('user') ?? '');
  if (!uuid.test(conv) || !uuid.test(user)) go(base, '?error=1');
  const { error } = await (await createClient()).rpc('add_group_member', { p_conv: conv, p_user: user });
  go(base, error ? `?dm=${conv}&error=1` : `?dm=${conv}`);
}

export async function leaveGroup(base: string, conv: string) {
  if (!uuid.test(conv)) go(base, '?error=1');
  await (await createClient()).rpc('leave_group', { p_conv: conv });
  go(base);
}
