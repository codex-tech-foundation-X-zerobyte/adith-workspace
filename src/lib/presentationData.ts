import { createClient } from '@/lib/supabase/server';
import type { RoomState } from '@/components/ws/LiveRoom';

export type SessionRow = { id: string; title: string; presenter: string; company: string; status: string; startedAt: string; endedAt: string | null };

export async function sessionsList(): Promise<SessionRow[]> {
  const supabase = await createClient();
  const [{ data: ss }, { data: cos }] = await Promise.all([
    supabase.from('presentation_sessions').select('id, title, presenter_id, company_id, status, started_at, ended_at').order('started_at', { ascending: false }).limit(40),
    supabase.from('companies').select('id, name'),
  ]);
  const ids = Array.from(new Set<string>((ss ?? []).map((s) => s.presenter_id as string)));
  const { data: ps } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map((ps ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'Colleague') as string])), co = new Map((cos ?? []).map((c) => [c.id as string, c.name as string]));
  return (ss ?? []).map((s) => ({ id: s.id, title: s.title, presenter: who.get(s.presenter_id as string) ?? 'Colleague', company: s.company_id ? co.get(s.company_id as string) ?? '' : 'Whole group', status: s.status, startedAt: s.started_at, endedAt: s.ended_at }));
}

// One session for the room: its state, who is presenting, the caller, the dashboard numbers and (presenter only) the notes from the saved deck.
export async function loadRoom(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: s } = await supabase.from('presentation_sessions').select('id, title, presenter_id, deck_id, status, state').eq('id', id).maybeSingle();
  if (!s) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: pr }, { data: me }, { data: cos }, { data: tasks }] = await Promise.all([
    supabase.from('profiles').select('full_name, email').eq('id', s.presenter_id).maybeSingle(),
    supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle(),
    supabase.from('companies').select('id, name, accent').order('name'), supabase.from('tasks').select('company_id, status'),
  ]);
  const isPresenter = s.presenter_id === user.id;
  let notes: string[] = [];
  if (isPresenter && s.deck_id) { const { data: d } = await supabase.from('presentations').select('slides').eq('id', s.deck_id).maybeSingle(); notes = ((d?.slides ?? []) as { notes?: string }[]).map((x) => x.notes ?? ''); }
  const bars = (cos ?? []).map((c) => { const t = (tasks ?? []).filter((x) => x.company_id === c.id); return { name: c.name as string, pct: t.length ? Math.round((t.filter((x) => x.status === 'done').length / t.length) * 100) : 0, color: c.accent as string }; });
  return { id: s.id as string, title: s.title as string, ended: s.status === 'ended', state: s.state as RoomState, isPresenter, presenterName: (pr?.full_name || pr?.email || 'Colleague') as string, me: { id: user.id, name: (me?.full_name || me?.email || 'Someone') as string }, bars, notes };
}
