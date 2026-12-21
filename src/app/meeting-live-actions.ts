'use server';
import { createClient } from '@/lib/supabase/server';

// Quick-document from the floating live-meeting bar, usable from any workspace page.
// Access is decided the same way as joining: meeting_info refuses people who may not
// enter (including locked rooms), and the writes themselves run under row security
// as the signed-in person, so only company staff can document into the record.
const CODE = /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i;

async function liveMeeting(code: string) {
  if (!CODE.test(code)) return null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: info, error } = await supabase.rpc('meeting_info', { p_code: code.toLowerCase() });
  if (error || !info) return null;
  const id = (info as { id: string }).id;
  const { data: m } = await supabase.from('meetings')
    .select('id, company_id, title, notes, starts_at, duration_min, ended_at, companies(slug)')
    .eq('id', id).maybeSingle();
  if (!m) return null; // signed in but not staff of this company: can join, cannot document
  const { data: prof } = await supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle();
  const name = prof?.full_name?.trim() || (prof?.email ?? 'Member').split('@')[0];
  return { supabase, user, name, meeting: m as unknown as { id: string; company_id: string; title: string; notes: string | null; starts_at: string; duration_min: number; ended_at: string | null; companies: { slug: string } | { slug: string }[] | null } };
}

// Company slug and timing for the floating bar's navigation links and clock.
export async function liveMeetingContext(code: string): Promise<{ ok: boolean; slug?: string; startsAt?: string; durationMin?: number }> {
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false };
  const co = Array.isArray(ctx.meeting.companies) ? ctx.meeting.companies[0] : ctx.meeting.companies;
  return { ok: true, slug: co?.slug, startsAt: ctx.meeting.starts_at, durationMin: ctx.meeting.duration_min };
}

export async function quickMeetingNote(code: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const t = text.trim().slice(0, 4000);
  if (t.length < 2) return { ok: false, error: 'Write the note first.' };
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false, error: 'You cannot document into this meeting.' };
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(new Date());
  const entry = `[${time} ${ctx.name}] ${t}`;
  const notes = (ctx.meeting.notes ? `${ctx.meeting.notes}\n\n${entry}` : entry).slice(0, 20000);
  const { error } = await ctx.supabase.from('meetings').update({ notes }).eq('id', ctx.meeting.id);
  return error ? { ok: false, error: 'The note was not saved. Try again.' } : { ok: true };
}

export async function quickMeetingAction(code: string, title: string): Promise<{ ok: boolean; error?: string }> {
  const t = title.trim().slice(0, 200);
  if (t.length < 3) return { ok: false, error: 'Write the action item first.' };
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false, error: 'You cannot document into this meeting.' };
  const { error } = await ctx.supabase.from('meeting_actions').insert({ meeting_id: ctx.meeting.id, company_id: ctx.meeting.company_id, title: t });
  return error ? { ok: false, error: 'The action item was not saved. Try again.' } : { ok: true };
}

export async function quickMeetingDecision(code: string, title: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const t = title.trim().slice(0, 200), b = (body.trim() || t).slice(0, 20000);
  if (t.length < 3) return { ok: false, error: 'Write the decision first.' };
  const ctx = await liveMeeting(code);
  if (!ctx) return { ok: false, error: 'You cannot document into this meeting.' };
  const { error } = await ctx.supabase.from('office_decisions').insert({
    company_id: ctx.meeting.company_id, title: t, body: `${b}\n\nDecided in the meeting: ${ctx.meeting.title}`, created_by: ctx.user.id,
  });
  return error ? { ok: false, error: 'The decision was not saved. Try again.' } : { ok: true };
}
