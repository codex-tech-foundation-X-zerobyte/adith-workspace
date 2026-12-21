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
  const backRaw = String(formData.get('back') ?? '/hq/presentations');
  const back = /^\/(hq|c\/[a-z0-9-]+)\/presentations$/.test(backRaw) ? backRaw : '/hq/presentations';
  const title = String(formData.get('title') ?? '').trim(), audience = String(formData.get('audience') ?? 'group'), deck = String(formData.get('deck') ?? ''), client = String(formData.get('client') ?? '');
  if (title.length < 3 || title.length > 120 || (audience !== 'group' && !uuid.test(audience)) || (deck && !uuid.test(deck))) redirect(`${back}?error=1`);
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  let slides: { title: string; subtitle: string }[] = [];
  if (deck) { const { data } = await supabase.from('presentations').select('slides').eq('id', deck).maybeSingle(); slides = ((data?.slides ?? []) as { title: string; subtitle: string }[]).map((s) => ({ title: s.title, subtitle: s.subtitle })); }
  const { data, error } = await supabase.from('presentation_sessions').insert({
    title, presenter_id: user.id, company_id: audience === 'group' ? null : audience, deck_id: deck || null,
    state: { tab: slides.length ? 'slides' : 'dashboard', n: 0, slides, url: '', lines: [] },
  }).select('id').single();
  if (error || !data) redirect(`${back}?error=1`);
  // Optional named client (company sessions only; the database checks the
  // client really belongs to that company).
  if (client && uuid.test(client) && audience !== 'group') {
    await supabase.from('presentation_client_invites').insert({ session_id: data.id, client_user_id: client, invited_by: user.id });
  }
  redirect(`${back}/${data.id}`);
}

export async function endSession(id: string) {
  if (!uuid.test(id)) redirect('/hq/presentations');
  await (await createClient()).from('presentation_sessions').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', id);
  revalidatePath('/hq/presentations'); redirect('/hq/presentations');
}

// Invite a client of the session's company to watch (Batch F). The database
// checks presenter/admin + client membership; a read-only co-founder cannot.
export async function inviteClientToSession(sessionId: string, back: string, formData: FormData) {
  const client = String(formData.get('client') ?? '');
  const safeBack = /^\/(hq|c\/[a-z0-9-]+)\/presentations\/[0-9a-f-]{36}$/i.test(back) ? back : '/hq/presentations';
  if (!uuid.test(sessionId) || !uuid.test(client)) redirect(safeBack);
  const supabase = await createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  await supabase.from('presentation_client_invites').insert({ session_id: sessionId, client_user_id: client, invited_by: user.id });
  revalidatePath(safeBack);
  redirect(safeBack);
}

export async function removeClientFromSession(sessionId: string, back: string, clientUserId: string) {
  const safeBack = /^\/(hq|c\/[a-z0-9-]+)\/presentations\/[0-9a-f-]{36}$/i.test(back) ? back : '/hq/presentations';
  if (!uuid.test(sessionId) || !uuid.test(clientUserId)) redirect(safeBack);
  await (await createClient()).from('presentation_client_invites').delete()
    .eq('session_id', sessionId).eq('client_user_id', clientUserId);
  revalidatePath(safeBack);
  redirect(safeBack);
}
