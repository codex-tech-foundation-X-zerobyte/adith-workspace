import { createClient } from '@/lib/supabase/server';

export type Person = { id: string; name: string; companies: string };
export type Convo = { id: string; other_id: string | null; other_name: string; last_body: string | null; last_at: string; unread: number; is_group: boolean; member_count: number };
export type Channel = { id: string; name: string; companyId: string; company: string; accent: string };
export type Attachment = { path: string; name: string; size: number };
export type Msg = { id: string; author_id: string; body: string; created_at: string; attachments?: Attachment[] };
export type Current =
  | { kind: 'dm'; id: string; title: string; subtitle: string; otherId: string; group: { members: { id: string; name: string }[] } | null }
  | { kind: 'ch'; id: string; title: string; subtitle: string; companyId: string; accent: string }
  | null;

const UUID = /^[0-9a-f-]{36}$/i;

// Everything the messenger needs for one screen. Row security decides what each person may see; nothing here widens it.
export async function loadMessenger(opts: { companyId?: string; dm?: string; ch?: string; q?: string }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id ?? '';
  const [{ data: dirRows }, { data: convRows }, { data: chRows }, { data: me }] = await Promise.all([
    supabase.rpc('message_directory'), supabase.rpc('my_conversations'),
    (opts.companyId ? supabase.from('channels').select('id, name, company_id, companies(name, accent)').eq('company_id', opts.companyId) : supabase.from('channels').select('id, name, company_id, companies(name, accent)')).order('name'),
    supabase.from('profiles').select('full_name, email').eq('id', uid).maybeSingle(),
  ]);
  const directory = (dirRows ?? []) as Person[], convos = (convRows ?? []) as Convo[];
  const channels: Channel[] = ((chRows ?? []) as unknown as { id: string; name: string; company_id: string; companies: { name: string; accent: string } | { name: string; accent: string }[] | null }[]).map((c) => {
    const co = Array.isArray(c.companies) ? c.companies[0] : c.companies;
    return { id: c.id, name: c.name, companyId: c.company_id, company: co?.name ?? '', accent: co?.accent ?? 'var(--ac)' };
  }).sort((a, b) => a.company.localeCompare(b.company) || (a.name === 'general' ? -1 : b.name === 'general' ? 1 : a.name.localeCompare(b.name)));
  const myName = me?.full_name?.trim() || (me?.email ?? 'You').split('@')[0];

  let current: Current = null, messages: Msg[] = [];
  const names: Record<string, string> = { [uid]: myName };
  const q = (opts.q ?? '').trim().slice(0, 80).replace(/[%,()\\]/g, ' ');

  if (opts.dm && UUID.test(opts.dm)) {
    const c = convos.find((x) => x.id === opts.dm);
    if (c) {
      let group: { members: { id: string; name: string }[] } | null = null;
      if (c.is_group) {
        const { data: mem } = await supabase.rpc('group_members', { p_conv: c.id });
        group = { members: (mem ?? []) as { id: string; name: string }[] };
        for (const m of group.members) if (m.id !== uid) names[m.id] = m.name;
      } else if (c.other_id) names[c.other_id] = c.other_name;
      current = { kind: 'dm', id: c.id, title: c.other_name, otherId: c.other_id ?? '', group,
        subtitle: c.is_group ? `Group of ${c.member_count} people` : directory.find((p) => p.id === c.other_id)?.companies ?? 'Direct message' };
      const { data } = await supabase.from('direct_messages').select('id, author_id, body, created_at, attachments').eq('conversation_id', c.id).order('created_at', { ascending: false }).limit(100);
      messages = ((data ?? []) as Msg[]).reverse();
    }
  } else {
    const ch = channels.find((c) => c.id === opts.ch) ?? channels.find((c) => c.name === opts.ch && (!opts.companyId || c.companyId === opts.companyId))
      ?? (opts.ch ? undefined : channels.find((c) => c.name === 'general') ?? channels[0]);
    if (ch) {
      current = { kind: 'ch', id: ch.id, title: `# ${ch.name}`, subtitle: `Everyone at ${ch.company} can read and post here.`, companyId: ch.companyId, accent: ch.accent };
      const base = supabase.from('messages').select('id, author_id, body, created_at, attachments').eq('channel_id', ch.id);
      const { data } = await (q.length >= 2 ? base.ilike('body', `%${q}%`) : base).order('created_at', { ascending: false }).limit(100);
      messages = ((data ?? []) as Msg[]).reverse();
      const { data: staff } = await supabase.rpc('company_staff_names', { cid: ch.companyId });
      for (const s of (staff ?? []) as { id: string; name: string }[]) names[s.id] = names[s.id] && s.id === uid ? names[s.id] : s.name;
    }
  }
  return { uid, myName, directory, convos, channels, current, messages, names, q };
}
