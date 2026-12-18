'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { randomBytes } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES, uniqueSlug } from '@/lib/market';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = /^[0-9a-f-]{36}$/i;
const D = '/sell/dashboard';
const ZIP = new Set(['application/zip', 'application/x-zip-compressed', 'application/x-zip']);

export async function applyAsSeller(formData: FormData) {
  const name = text(formData, 'name'), bio = text(formData, 'bio'), website = text(formData, 'website');
  if (name.length < 2 || name.length > 60 || bio.length > 1000 || (website && !/^https:\/\/\S+$/.test(website))) redirect(`${D}?error=1`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase.from('vendors').insert({ user_id: user.id, display_name: name, slug: uniqueSlug(name), bio: bio || null, website: website || null });
  revalidatePath(D);
  redirect(`${D}${error ? '?error=1' : ''}`);
}

function templateFields(f: FormData) {
  const title = text(f, 'title'), summary = text(f, 'summary'), description = String(f.get('description') ?? '').trim();
  const category = text(f, 'category'), demo = text(f, 'demo'), priceNum = Number(text(f, 'price') || 0);
  const cents = Math.round(priceNum * 100), extRaw = text(f, 'extended_price'), ext = extRaw ? Math.round(Number(extRaw) * 100) : null;
  const ok = title.length >= 3 && title.length <= 120 && summary.length >= 10 && summary.length <= 300 && description.length <= 10000
    && CATEGORIES[category] && (!demo || /^https:\/\/\S+$/.test(demo)) && Number.isFinite(cents) && cents >= 0 && cents <= 1000000000 && (ext === null || (Number.isFinite(ext) && ext >= 1 && ext <= 1000000000 && ext > cents));
  return ok ? { title, summary, description: description || null, category, demo_url: demo || null, price_cents: cents, extended_price_cents: ext, rights_confirmed: f.get('rights') === 'yes' } : null;
}

export async function createTemplate(formData: FormData) {
  const v = templateFields(formData);
  if (!v) redirect(`${D}/templates/new?error=1`);
  const supabase = await createClient();
  const { data: vendor } = await supabase.from('vendors').select('id').maybeSingle();
  if (!vendor) redirect(D);
  const { data, error } = await supabase.from('templates').insert({ ...v, vendor_id: vendor.id, slug: uniqueSlug(v.title) }).select('id').single();
  revalidatePath(D);
  redirect(error || !data ? `${D}/templates/new?error=1` : `${D}/templates/${data.id}?saved=1`);
}

export async function saveTemplate(id: string, formData: FormData) {
  const v = templateFields(formData), back = `${D}/templates/${id}`;
  if (!uuid.test(id) || !v) redirect(`${back}?error=1`);
  const { error } = await (await createClient()).from('templates').update(v).eq('id', id);
  revalidatePath(D);
  redirect(`${back}${error ? '?error=1' : '?saved=1'}`);
}

export async function uploadCode(id: string, formData: FormData) {
  const back = `${D}/templates/${id}`, file = formData.get('code');
  if (!uuid.test(id) || !(file instanceof File) || file.size < 1 || file.size > 25 * 1024 * 1024 || !ZIP.has(file.type) || !/\.zip$/i.test(file.name)) redirect(`${back}?error=zip`);
  const supabase = await createClient();
  const { data: t } = await supabase.from('templates').select('vendor_id, code_path').eq('id', id).maybeSingle();
  if (!t) redirect(`${back}?error=1`);
  const path = `${t.vendor_id}/${id}-${randomBytes(4).toString('hex')}.zip`;
  const up = await supabase.storage.from('template-code').upload(path, file, { contentType: 'application/zip', upsert: false });
  if (up.error) redirect(`${back}?error=1`);
  const { error } = await supabase.from('templates').update({ code_path: path }).eq('id', id);
  if (error) { await supabase.storage.from('template-code').remove([path]); redirect(`${back}?error=1`); }
  if (t.code_path) await supabase.storage.from('template-code').remove([t.code_path]);
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

export async function submitForReview(id: string) {
  if (!uuid.test(id)) redirect(`${D}?error=1`);
  const { error } = await (await createClient()).rpc('submit_template', { p_id: id });
  revalidatePath(D);
  redirect(`${D}/templates/${id}${error ? `?error=${encodeURIComponent(error.message.includes('code') ? 'nocode' : '1')}` : '?submitted=1'}`);
}

export async function deleteTemplate(id: string) {
  if (!uuid.test(id)) redirect(`${D}?error=1`);
  const supabase = await createClient();
  const { data: t } = await supabase.from('templates').select('code_path').eq('id', id).maybeSingle();
  const { error } = await supabase.from('templates').delete().eq('id', id);
  if (!error && t?.code_path) await supabase.storage.from('template-code').remove([t.code_path]);
  revalidatePath(D);
  redirect(`${D}/listings${error ? '?error=1' : ''}`);
}
