'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f-]{36}$/i;

// A deck is typed as plain text: slides are separated by a line with ---. Line 1 is the title, line 2 the subtitle, the rest are presenter notes.
function parseSlides(text: string) {
  return text.split(/^\s*---\s*$/m).map((b) => b.trim()).filter(Boolean).slice(0, 60).map((b) => {
    const [title = '', subtitle = '', ...notes] = b.split('\n');
    return { title: title.trim().slice(0, 120), subtitle: subtitle.trim().slice(0, 200), notes: notes.join('\n').trim().slice(0, 1000) };
  });
}

export async function createDeck(formData: FormData) {
  const title = String(formData.get('title') ?? '').trim(), slides = parseSlides(String(formData.get('slides') ?? ''));
  if (title.length < 3 || title.length > 120 || slides.length === 0) redirect('/hq/presentations?error=1');
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase.from('presentations').insert({ title, slides, created_by: user.id });
  revalidatePath('/hq/presentations');
  redirect(error ? '/hq/presentations?error=1' : '/hq/presentations?deck=1');
}

export async function deleteDeck(id: string) {
  if (!uuid.test(id)) redirect('/hq/presentations');
  await (await createClient()).from('presentations').delete().eq('id', id);
  revalidatePath('/hq/presentations'); redirect('/hq/presentations');
}

// Starts a live session for the whole group or one company, from a saved deck or from nothing. Notes stay in the deck, not in the shared state.
export async function startSession(formData: FormData) {
  const title = String(formData.get('title') ?? '').trim(), audience = String(formData.get('audience') ?? 'group'), deck = String(formData.get('deck') ?? '');
  if (title.length < 3 || title.length > 120 || (audience !== 'group' && !uuid.test(audience)) || (deck && !uuid.test(deck))) redirect('/hq/presentations?error=1');
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  let slides: { title: string; subtitle: string }[] = [];
  if (deck) { const { data } = await supabase.from('presentations').select('slides').eq('id', deck).maybeSingle(); slides = ((data?.slides ?? []) as { title: string; subtitle: string }[]).map((s) => ({ title: s.title, subtitle: s.subtitle })); }
  const { data, error } = await supabase.from('presentation_sessions').insert({
    title, presenter_id: user.id, company_id: audience === 'group' ? null : audience, deck_id: deck || null,
    state: { tab: slides.length ? 'slides' : 'dashboard', n: 0, slides, url: '', lines: [] },
  }).select('id').single();
  redirect(error || !data ? '/hq/presentations?error=1' : `/hq/presentations/${data.id}`);
}

export async function endSession(id: string) {
  if (!uuid.test(id)) redirect('/hq/presentations');
  await (await createClient()).from('presentation_sessions').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', id);
  revalidatePath('/hq/presentations'); redirect('/hq/presentations');
}
