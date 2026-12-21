import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';

// Background meeting work: the host's waiting-room poll, quick-document from
// the floating live bar, and the meeting record's live updates. These run
// through a route handler (POST /api/meeting/live), never through Server
// Actions: a Server Action re-renders the current page and trips the global
// "Done" toast + loading bar, so polling one every few seconds made the
// whole workspace look like it was refreshing while Samuel documented
// (21 Dec: "you did not fix it"). A plain fetch does neither.
//
// Access is decided the same way as joining: meeting_info refuses people who
// may not enter (including locked rooms), and the writes themselves run
// under row security as the signed-in person. A general group meeting
// (scope 'general', no company) can be documented by any ADITH staff member;
// its quick decisions are written into the minutes, since office_decisions
// stays per-company.
const CODE = /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i;
const UUID = /^[0-9a-f-]{36}$/i;

type MeetingRow = {
  id: string; company_id: string | null; scope: string; title: string;
  notes: string | null; starts_at: string; duration_min: number;
  ended_at: string | null; companies: { slug: string } | { slug: string }[] | null;
};

async function liveMeeting(code: string) {
  if (!CODE.test(code)) return null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: info, error } = await supabase.rpc('meeting_info', { p_code: code.toLowerCase() });
  if (error || !info) return null;
  const id = (info as { id: string }).id;
  const { data: m } = await supabase.from('meetings')
    .select('id, company_id, scope, title, notes, starts_at, duration_min, ended_at, companies(slug)')
    .eq('id', id).maybeSingle();
  if (!m) return null; // signed in but not staff: can join, cannot document
  const { data: prof } = await supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle();
  const name = prof?.full_name?.trim() || (prof?.email ?? 'Member').split('@')[0];
  return { supabase, user, name, meeting: m as unknown as MeetingRow };
}

const lagosTime = () => new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos',
}).format(new Date());

async function appendToMinutes(ctx: NonNullable<Awaited<ReturnType<typeof liveMeeting>>>, entry: string) {
  const notes = (ctx.meeting.notes ? `${ctx.meeting.notes}\n\n${entry}` : entry).slice(0, 20000);
  const { error } = await ctx.supabase.from('meetings').update({ notes }).eq('id', ctx.meeting.id);
  return !error;
}

// Company slug and timing for the floating bar's navigation links and clock.
// A general group meeting has no company slug; the bar links to HQ meetings.
export async function liveMeetingContext(code: string) {
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false as const };
  const co = Array.isArray(ctx.meeting.companies) ? ctx.meeting.companies[0] : ctx.meeting.companies;
  return {
    ok: true as const, slug: co?.slug, scope: ctx.meeting.scope,
    startsAt: ctx.meeting.starts_at, durationMin: ctx.meeting.duration_min,
  };
}

export async function quickMeetingNote(code: string, text: string) {
  const t = text.trim().slice(0, 4000);
  if (t.length < 2) return { ok: false, error: 'Write the note first.' };
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false, error: 'You cannot document into this meeting.' };
  const saved = await appendToMinutes(ctx, `[${lagosTime()} ${ctx.name}] ${t}`);
  return saved ? { ok: true } : { ok: false, error: 'The note was not saved. Try again.' };
}

export async function quickMeetingAction(code: string, title: string) {
  const t = title.trim().slice(0, 200);
  if (t.length < 3) return { ok: false, error: 'Write the action item first.' };
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false, error: 'You cannot document into this meeting.' };
  const { error } = await ctx.supabase.from('meeting_actions')
    .insert({ meeting_id: ctx.meeting.id, company_id: ctx.meeting.company_id, title: t });
  return error ? { ok: false, error: 'The action item was not saved. Try again.' } : { ok: true };
}

export async function quickMeetingDecision(code: string, title: string, body: string) {
  const t = title.trim().slice(0, 200), b = (body.trim() || t).slice(0, 20000);
  if (t.length < 3) return { ok: false, error: 'Write the decision first.' };
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false, error: 'You cannot document into this meeting.' };
  if (!ctx.meeting.company_id) {
    // General group meeting: the decision belongs to the whole group, so it
    // is recorded in the minutes where every staff member can read it.
    const saved = await appendToMinutes(ctx, `[${lagosTime()} ${ctx.name}] Decision: ${b}`);
    return saved ? { ok: true } : { ok: false, error: 'The decision was not saved. Try again.' };
  }
  const { error } = await ctx.supabase.from('office_decisions').insert({
    company_id: ctx.meeting.company_id, title: t,
    body: `${b}\n\nDecided in the meeting: ${ctx.meeting.title}`, created_by: ctx.user.id,
  });
  return error ? { ok: false, error: 'The decision was not saved. Try again.' } : { ok: true };
}

// The host's view of who is waiting (polled while the host is in the room).
// The host is checked by the database as the signed-in person; the waiting
// list itself is only ever touched with the service key.
export async function hostWaiting(code: string) {
  const empty = { ok: false as const, list: [] as { id: string; name: string }[] };
  if (!CODE.test(code)) return empty;
  const supabase = await createClient();
  const { data } = await supabase.rpc('meeting_info', { p_code: code.toLowerCase() });
  const info = data as { is_host: boolean; locked?: boolean; waiting_room?: boolean } | null;
  if (!info?.is_host) return empty;
  let admin; try { admin = adminClient(); } catch { return empty; }
  const { data: list } = await admin.rpc('meeting_wait_list', { p_code: code.toLowerCase() });
  return {
    ok: true as const,
    list: ((list ?? []) as { id: string; name: string }[]).map((w) => ({ id: w.id, name: w.name })),
    locked: info.locked, waiting: info.waiting_room,
  };
}

// ---- Meeting record (minutes + action items) live updates, in place ----
export async function meetingLiveState(id: string) {
  if (!UUID.test(id)) return { ok: false as const };
  const supabase = await createClient();
  const [{ data: m }, { data: acts }] = await Promise.all([
    supabase.from('meetings').select('notes').eq('id', id).maybeSingle(),
    supabase.from('meeting_actions').select('id, title, assignee_id, due_date, done').eq('meeting_id', id).order('created_at'),
  ]);
  if (!m) return { ok: false as const };
  return { ok: true as const, notes: m.notes ?? '', actions: acts ?? [] };
}

export async function saveNotesInline(id: string, notes: string) {
  if (!UUID.test(id)) return { ok: false, error: 'That meeting was not found.' };
  const { error } = await (await createClient()).from('meetings')
    .update({ notes: notes.trim() ? notes.slice(0, 20000) : null }).eq('id', id);
  return error ? { ok: false, error: 'The notes were not saved. Try again.' } : { ok: true };
}

export async function addActionInline(id: string, title: string, due: string | null) {
  const t = title.trim().slice(0, 200);
  if (!UUID.test(id) || !t) return { ok: false as const, error: 'Write the action item first.' };
  const { data, error } = await (await createClient()).from('meeting_actions')
    .insert({ meeting_id: id, title: t, due_date: due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null })
    .select('id, title, assignee_id, due_date, done').single();
  return error || !data
    ? { ok: false as const, error: 'The action item was not saved. Try again.' }
    : { ok: true as const, action: data };
}

export async function toggleActionInline(id: string, actionId: string, done: boolean) {
  if (!UUID.test(id) || !UUID.test(actionId)) return { ok: false, error: 'That action item was not found.' };
  const { error } = await (await createClient()).from('meeting_actions')
    .update({ done }).eq('id', actionId).eq('meeting_id', id);
  return error ? { ok: false, error: 'That was not saved. Try again.' } : { ok: true };
}
