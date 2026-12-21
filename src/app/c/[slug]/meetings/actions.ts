'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  addActionInline as addInline, meetingLiveState as liveState,
  saveNotesInline as saveInline, toggleActionInline as toggleInline,
} from '@/lib/meetingLiveServer';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = /^[0-9a-f-]{36}$/i;

// "2026-11-25T14:30" typed in the person's own time zone -> the real moment in time
function toInstant(local: string, offsetMin: number) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !Number.isFinite(offsetMin) || Math.abs(offsetMin) > 840) return null;
  const ms = Date.parse(`${local}:00Z`) + offsetMin * 60000;
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export async function scheduleMeeting(slug: string, formData: FormData) {
  const back = `/c/${slug}/meetings`;
  const title = text(formData, 'title'), agenda = text(formData, 'agenda'), location = text(formData, 'location');
  const duration = Number(text(formData, 'duration') || 30);
  const startsAt = toInstant(text(formData, 'starts'), Number(text(formData, 'tzoffset')));
  if (title.length < 3 || title.length > 160 || agenda.length > 4000 || location.length > 300 || !startsAt || !(duration >= 5 && duration <= 720)) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company) redirect('/login');
  const access = text(formData, 'access') === 'signed_in' ? 'signed_in' : 'staff';
  const { data, error } = await supabase.from('meetings').insert({
    company_id: company.id, title, agenda: agenda || null, location: location || null, starts_at: startsAt, duration_min: Math.round(duration), created_by: user.id, join_access: access,
  }).select('id').single();
  revalidatePath(back);
  redirect(error || !data ? `${back}?error=1` : `${back}?m=${data.id}`);
}

export async function saveNotes(slug: string, id: string, formData: FormData) {
  const back = `/c/${slug}/meetings?m=${id}`;
  const notes = String(formData.get('notes') ?? '').slice(0, 20000);
  if (!uuid.test(id)) redirect(`${back}&error=1`);
  const { error } = await (await createClient()).from('meetings').update({ notes: notes.trim() || null }).eq('id', id);
  revalidatePath(back);
  redirect(`${back}${error ? '&error=1' : '&saved=1'}`);
}

export async function addAction(slug: string, id: string, formData: FormData) {
  const back = `/c/${slug}/meetings?m=${id}`;
  const title = text(formData, 'title'), due = text(formData, 'due'), assignee = text(formData, 'assignee');
  if (!uuid.test(id) || !title || title.length > 200) redirect(`${back}&error=1`);
  const { error } = await (await createClient()).from('meeting_actions').insert({
    meeting_id: id, title, due_date: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null, assignee_id: uuid.test(assignee) ? assignee : null,
  });
  revalidatePath(back);
  redirect(`${back}${error ? '&error=1' : ''}`);
}

export async function toggleAction(slug: string, id: string, actionId: string, done: boolean) {
  const back = `/c/${slug}/meetings?m=${id}`;
  if (!uuid.test(actionId)) redirect(`${back}&error=1`);
  const { error } = await (await createClient()).from('meeting_actions').update({ done }).eq('id', actionId).eq('meeting_id', id);
  revalidatePath(back);
  redirect(`${back}${error ? '&error=1' : ''}`);
}

export async function deleteMeeting(slug: string, id: string) {
  const back = `/c/${slug}/meetings`;
  if (!uuid.test(id)) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).from('meetings').delete().eq('id', id);
  revalidatePath(back);
  redirect(`${back}${error ? '?error=1' : ''}`);
}

// Start a meeting right now and go straight into its room. Anyone at the company can join from the link.
export async function startMeeting(slug: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!user || !company) redirect('/login');
  const stamp = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date());
  const { data, error } = await supabase.from('meetings').insert({ company_id: company.id, title: `Quick meeting ${stamp} UTC`, starts_at: new Date().toISOString(), duration_min: 60, created_by: user.id }).select('room_code').single();
  redirect(error || !data ? `/c/${slug}/meetings?error=1` : `/meet/${data.room_code}`);
}

export async function setMeetingAccess(slug: string, id: string, formData: FormData) {
  if (!uuid.test(id)) redirect(`/c/${slug}/meetings`);
  const access = text(formData, 'access') === 'signed_in' ? 'signed_in' : 'staff';
  const { error } = await (await createClient()).from('meetings').update({ join_access: access }).eq('id', id);
  revalidatePath(`/c/${slug}/meetings`);
  redirect(`/c/${slug}/meetings?m=${id}${error ? '&error=1' : ''}`);
}

export async function resetMeetingLink(slug: string, id: string) {
  if (!uuid.test(id)) redirect(`/c/${slug}/meetings`);
  const { error } = await (await createClient()).rpc('reset_meeting_link', { p_id: id });
  revalidatePath(`/c/${slug}/meetings`);
  redirect(`/c/${slug}/meetings?m=${id}${error ? '&error=1' : '&saved=1'}`);
}

// ---- In-place variants for the documenting island. The island now calls
// POST /api/meeting/live (a Server Action re-renders the page and trips the
// global toast/loading bar); these stay for any older cached client and
// delegate to the same logic. ----

export async function saveNotesInline(_slug: string, id: string, notes: string) { return saveInline(id, notes); }
export async function addActionInline(_slug: string, id: string, title: string, due: string | null) { return addInline(id, title, due); }
export async function toggleActionInline(_slug: string, id: string, actionId: string, done: boolean) { return toggleInline(id, actionId, done); }
export async function meetingLiveState(_slug: string, id: string) { return liveState(id); }
