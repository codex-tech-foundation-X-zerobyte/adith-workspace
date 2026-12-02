'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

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
  const { data, error } = await supabase.from('meetings').insert({
    company_id: company.id, title, agenda: agenda || null, location: location || null, starts_at: startsAt, duration_min: Math.round(duration), created_by: user.id,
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
