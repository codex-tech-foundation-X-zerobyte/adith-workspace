'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = /^[0-9a-f-]{36}$/i;
const done = (q = '') => { revalidatePath('/hq/live'); revalidatePath('/live'); redirect(`/hq/live${q}`); };

export async function createStream(formData: FormData) {
  const title = text(formData, 'title'), description = text(formData, 'description');
  const playback = text(formData, 'playback'), ingest = text(formData, 'ingest'), key = text(formData, 'key');
  const when = text(formData, 'when'), offset = Number(text(formData, 'tzoffset'));
  let scheduled: string | null = null;
  if (when) {
    const ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) && Math.abs(offset) <= 840 ? Date.parse(`${when}:00Z`) + offset * 60000 : NaN;
    if (Number.isNaN(ms)) redirect('/hq/live?error=1');
    scheduled = new Date(ms).toISOString();
  }
  if (title.length < 3 || title.length > 160 || description.length > 2000) redirect('/hq/live?error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data, error } = await supabase.from('live_streams').insert({
    title, description: description || null, playback_url: playback || null, scheduled_at: scheduled, created_by: user.id,
  }).select('id').single();
  if (error || !data) redirect('/hq/live?error=1');
  if (ingest) {
    const r = await supabase.from('live_stream_ingest').insert({ stream_id: data.id, ingest_url: ingest, stream_key: key || null });
    if (r.error) { await supabase.from('live_streams').delete().eq('id', data.id); redirect('/hq/live?error=ingest'); }
  }
  done('?created=1');
}

export async function setStatus(id: string, status: 'live' | 'ended') {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).rpc('live_set_status', { p_id: id, p_status: status });
  done(error ? '?error=1' : '');
}

export async function deleteStream(id: string) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).from('live_streams').delete().eq('id', id);
  done(error ? '?error=1' : '');
}

export async function approveQuestion(id: string) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).from('live_questions').update({ approved: true }).eq('id', id);
  done(error ? '?error=1' : '');
}

export async function removeQuestion(id: string) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).from('live_questions').delete().eq('id', id);
  done(error ? '?error=1' : '');
}

// Console controls (the studio page). The database checks that the person is on the HQ team and writes the audit trail.
const back = (id: string, q = '') => { revalidatePath('/hq/live'); revalidatePath('/live'); redirect(`/hq/live?s=${id}${q}`); };
export async function setScene(id: string, scene: string) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).rpc('live_console_update', { p_id: id, p_scene: scene.slice(0, 40) });
  back(id, error ? '&error=1' : '');
}
export async function setActiveSource(id: string, name: string) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).rpc('live_console_update', { p_id: id, p_active_source: name.slice(0, 40) });
  back(id, error ? '&error=1' : '');
}
export async function setPublic(id: string, on: boolean) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const { error } = await (await createClient()).rpc('live_console_update', { p_id: id, p_public: on });
  back(id, error ? '&error=1' : '');
}
export async function addSource(id: string, formData: FormData) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const name = text(formData, 'name').slice(0, 40), kind = text(formData, 'kind');
  const supabase = await createClient();
  const { data: s } = await supabase.from('live_streams').select('sources').eq('id', id).maybeSingle();
  const list = ((s?.sources ?? []) as { name: string; kind: string }[]);
  if (!name || list.some((x) => x.name === name)) back(id, '&error=1');
  const { error } = await supabase.rpc('live_set_sources', { p_id: id, p_sources: [...list, { name, kind }] });
  back(id, error ? '&error=1' : '');
}
export async function removeSource(id: string, name: string) {
  if (!uuid.test(id)) redirect('/hq/live?error=1');
  const supabase = await createClient();
  const { data: s } = await supabase.from('live_streams').select('sources').eq('id', id).maybeSingle();
  const { error } = await supabase.rpc('live_set_sources', { p_id: id, p_sources: ((s?.sources ?? []) as { name: string }[]).filter((x) => x.name !== name) });
  back(id, error ? '&error=1' : '');
}
