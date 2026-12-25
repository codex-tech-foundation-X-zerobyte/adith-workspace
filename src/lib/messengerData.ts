import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';

export type Person = { id: string; name: string; companies: string; avatarUrl: string | null; presence: string };
export type Convo = { id: string; other_id: string | null; other_name: string; last_body: string | null; last_at: string; unread: number; is_group: boolean; member_count: number; avatarUrl: string | null; presence: string };
export type Channel = { id: string; name: string; companyId: string; company: string; accent: string; readOnly: boolean };
export type Attachment = { path: string; name: string; size: number };
export type Msg = { id: string; author_id: string; body: string; created_at: string; attachments?: Attachment[] };
export type Member = { id: string; name: string; avatarUrl: string | null; presence: string };
export type Current =
  | { kind: 'dm'; id: string; title: string; subtitle: string; otherId: string; avatarUrl: string | null; presence: string; canPost: boolean; group: { members: Member[] } | null }
  | { kind: 'ch'; id: string; title: string; subtitle: string; companyId: string; accent: string; canPost: boolean; members: Member[] }
  | null;

const UUID = /^[0-9a-f-]{36}$/i;

// Everything the messenger needs for one screen. Row security decides what
// each person may see; nothing here widens it. Batch C adds profile
// pictures, presence, and the Batch B read-only flag per channel (a
// co-founder reads another company's channel but cannot post or react;
// the database guard enforces it, the UI says so up front).
export async function loadMessenger(opts: { companyId?: string; dm?: string; ch?: string; q?: string }) {
  const supabase = await createClient();
  const [{ data: { user } }, access] = await Promise.all([supabase.auth.getUser(), getAccess()]);
  const uid = user?.id ?? '';
  const readOnlyIds = access?.readOnlyIds ?? new Set<string>();
  // Opening a DM/group means it is read: mark before loading unread counts
  // so this conversation and the sidebar badge do not keep the old number.
  if (opts.dm && UUID.test(opts.dm)) await supabase.rpc('mark_conversation_read', { p_conv: opts.dm });
  const [{ data: dirRows }, { data: convRows }, { data: chRows }, { data: me }, { data: presRows }] = await Promise.all([
    supabase.rpc('message_directory'), supabase.rpc('my_conversations'),
    (opts.companyId ? supabase.from('channels').select('id, name, company_id, companies(name, accent)').eq('company_id', opts.companyId) : supabase.from('channels').select('id, name, company_id, companies(name, accent)')).order('name'),
    supabase.from('profiles').select('full_name, email, avatar_url').eq('id', uid).maybeSingle(),
    supabase.from('office_presence').select('user_id, status, last_seen_at').limit(500),
  ]);
  const presence = new Map<string, string>();
  for (const p of presRows ?? []) {
    const fresh = p.last_seen_at && Date.now() - new Date(p.last_seen_at).getTime() < 15 * 60000;
    presence.set(p.user_id, fresh ? p.status : 'offline');
  }
  const rawDir = (dirRows ?? []) as { id: string; name: string; companies: string }[];
  const rawConvos = (convRows ?? []) as Omit<Convo, 'avatarUrl' | 'presence'>[];
  const avatarIds = Array.from(new Set([
    ...rawDir.map((p) => p.id),
    ...rawConvos.map((c) => c.other_id).filter(Boolean) as string[],
  ]));
  const { data: avRows } = avatarIds.length
    ? await supabase.from('profiles').select('id, avatar_url').in('id', avatarIds)
    : { data: [] as { id: string; avatar_url: string | null }[] };
  const avatarOf = new Map((avRows ?? []).map((p) => [p.id, p.avatar_url]));
  const directory: Person[] = rawDir.map((p) => ({ ...p, avatarUrl: avatarOf.get(p.id) ?? null, presence: presence.get(p.id) ?? 'offline' }));
  const convos: Convo[] = rawConvos.map((c) => ({
    ...c, unread: c.id === opts.dm ? 0 : c.unread,
    avatarUrl: c.other_id ? avatarOf.get(c.other_id) ?? null : null,
    presence: c.other_id ? presence.get(c.other_id) ?? 'offline' : 'offline',
  }));
  const channels: Channel[] = ((chRows ?? []) as unknown as { id: string; name: string; company_id: string; companies: { name: string; accent: string } | { name: string; accent: string }[] | null }[]).map((c) => {
    const co = Array.isArray(c.companies) ? c.companies[0] : c.companies;
    return { id: c.id, name: c.name, companyId: c.company_id, company: co?.name ?? '', accent: co?.accent ?? 'var(--ac)', readOnly: readOnlyIds.has(c.company_id) };
  }).sort((a, b) => a.company.localeCompare(b.company) || (a.name === 'general' ? -1 : b.name === 'general' ? 1 : a.name.localeCompare(b.name)));
  const myName = me?.full_name?.trim() || (me?.email ?? 'You').split('@')[0];

  let current: Current = null, messages: Msg[] = [];
  const names: Record<string, string> = { [uid]: myName };
  const avatars: Record<string, string | null> = { [uid]: me?.avatar_url ?? null };
  const q = (opts.q ?? '').trim().slice(0, 80).replace(/[%,()\\]/g, ' ');

  const enrich = async (members: { id: string; name: string }[]): Promise<Member[]> => {
    const missing = members.map((m) => m.id).filter((id) => !(id in avatars));
    if (missing.length) {
      const { data } = await supabase.from('profiles').select('id, avatar_url').in('id', missing);
      for (const p of data ?? []) avatars[p.id] = p.avatar_url;
    }
    return members.map((m) => {
      names[m.id] = m.id === uid ? myName : m.name;
      return { ...m, avatarUrl: avatars[m.id] ?? null, presence: presence.get(m.id) ?? 'offline' };
    });
  };

  if (opts.dm && UUID.test(opts.dm)) {
    const c = convos.find((x) => x.id === opts.dm);
    if (c) {
      let group: { members: Member[] } | null = null;
      if (c.is_group) {
        const { data: mem } = await supabase.rpc('group_members', { p_conv: c.id });
        group = { members: await enrich((mem ?? []) as { id: string; name: string }[]) };
      } else if (c.other_id) { names[c.other_id] = c.other_name; avatars[c.other_id] = c.avatarUrl; }
      current = {
        kind: 'dm', id: c.id, title: c.other_name, otherId: c.other_id ?? '', group,
        avatarUrl: c.avatarUrl, presence: c.presence, canPost: true,
        subtitle: c.is_group ? `Group of ${c.member_count} people`
          : c.presence !== 'offline' ? `${c.presence === 'online' ? 'Online' : c.presence === 'busy' ? 'Busy' : 'On break'} · ${directory.find((p) => p.id === c.other_id)?.companies ?? 'Direct message'}`
          : directory.find((p) => p.id === c.other_id)?.companies ?? 'Direct message',
      };
      const base = supabase.from('direct_messages').select('id, author_id, body, created_at, attachments').eq('conversation_id', c.id);
      const { data } = await (q.length >= 2 ? base.ilike('body', `%${q}%`) : base).order('created_at', { ascending: false }).limit(100);
      messages = ((data ?? []) as Msg[]).reverse();
    }
  } else {
    const ch = channels.find((c) => c.id === opts.ch) ?? channels.find((c) => c.name === opts.ch && (!opts.companyId || c.companyId === opts.companyId))
      ?? (opts.ch ? undefined : channels.find((c) => c.name === 'general') ?? channels[0]);
    if (ch) {
      const { data: staff } = await supabase.rpc('company_staff_names', { cid: ch.companyId });
      const members = await enrich(((staff ?? []) as { id: string; name: string }[])
        .sort((a, b) => a.name.localeCompare(b.name)));
      current = {
        kind: 'ch', id: ch.id, title: `# ${ch.name}`, companyId: ch.companyId, accent: ch.accent,
        canPost: !ch.readOnly, members,
        subtitle: ch.readOnly
          ? `Read-only co-founder view of ${ch.company}. You can read, but posting is for ${ch.company} staff.`
          : `Everyone at ${ch.company} can read and post here.`,
      };
      const base = supabase.from('messages').select('id, author_id, body, created_at, attachments').eq('channel_id', ch.id);
      const { data } = await (q.length >= 2 ? base.ilike('body', `%${q}%`) : base).order('created_at', { ascending: false }).limit(100);
      messages = ((data ?? []) as Msg[]).reverse();
    }
  }
  // files shared in this thread (for the details pane)
  const files = messages.flatMap((m) => (m.attachments ?? []).map((f) => ({ ...f, at: m.created_at, by: names[m.author_id] ?? 'Colleague' }))).reverse();
  return { uid, myName, myAvatar: me?.avatar_url ?? null, directory, convos, channels, current, messages, names, avatars, presence: Object.fromEntries(presence), files, q };
}
