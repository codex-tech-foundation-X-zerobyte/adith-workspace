'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { KINDS } from '@/lib/siteAdmin';

const uuid = /^[0-9a-f-]{36}$/i;
const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

// Create or change one row of website content, uploading a picture when one is chosen. Only HQ can write (the database enforces it too).
export async function saveRow(kind: string, id: string, formData: FormData) {
  const cfg = KINDS[kind], back = `/hq/site/${kind}`;
  if (!cfg || (id !== 'new' && !uuid.test(id)) || (id === 'new' && cfg.fixed)) redirect(back);
  const supabase = await createClient(), row: Record<string, unknown> = {};
  for (const f of cfg.fields) {
    const raw = formData.get(f.name);
    if (f.type === 'checkbox') row[f.name] = raw === 'on';
    else if (f.type === 'number') row[f.name] = Number.parseInt(String(raw ?? '0'), 10) || 0;
    else if (f.type === 'companies') row[f.name] = formData.getAll(f.name).map(String).filter((v) => uuid.test(v));
    else if (f.type === 'company') row[f.name] = uuid.test(String(raw ?? '')) ? String(raw) : null;
    else if (f.type === 'image') {
      if (raw instanceof File && raw.size > 0) {
        const ext = TYPES[raw.type];
        if (!ext || raw.size > 5 * 1024 * 1024) redirect(`${back}/${id}?error=image`);
        const path = `${kind}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from('site-media').upload(path, raw, { contentType: raw.type });
        if (up.error) redirect(`${back}/${id}?error=image`);
        row[f.name] = supabase.storage.from('site-media').getPublicUrl(path).data.publicUrl;
      } else if (formData.get(`${f.name}__remove`) === 'on') row[f.name] = null;
    } else {
      const v = String(raw ?? '').replace(/\r\n/g, '\n').trim();
      if (f.required && !v) redirect(`${back}/${id}?error=1`);
      if (f.max && v.length > f.max) redirect(`${back}/${id}?error=1`);
      row[f.name] = v || null;
    }
  }
  if (kind === 'work' && !row.slug && typeof row.title === 'string') row.slug = slugify(row.title) || null;
  const q = supabase.from(cfg.table);
  const { error } = id === 'new' ? await q.insert(row) : await q.update(row).eq('id', id);
  if (error) redirect(`${back}/${id}?error=${/duplicate|unique/i.test(error.message) ? 'slug' : '1'}`);
  revalidatePath(cfg.page); revalidatePath('/companies'); revalidatePath('/services');
  redirect(`${back}?saved=1`);
}

export async function deleteRow(kind: string, id: string) {
  const cfg = KINDS[kind];
  if (!cfg || cfg.fixed || !uuid.test(id)) redirect('/hq');
  const { error } = await (await createClient()).from(cfg.table).delete().eq('id', id);
  revalidatePath(cfg.page);
  redirect(`/hq/site/${kind}${error ? '?error=1' : '?saved=1'}`);
}
