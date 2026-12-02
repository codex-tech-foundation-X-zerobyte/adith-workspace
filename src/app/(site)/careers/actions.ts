'use server';
import { createClient } from '@/lib/supabase/server';

export type ApplyResult = { ok: boolean; error?: string };

// Careers form: details, optional CV (PDF or DOCX, 5 MB) and consent. The database enforces the same limits.
export async function applyForJob(formData: FormData): Promise<ApplyResult> {
  if (String(formData.get('website') ?? '') !== '') return { ok: true }; // bot field
  const jobId = String(formData.get('job_id') ?? '');
  const f = (k: string, max: number) => String(formData.get(k) ?? '').trim().slice(0, max);
  const name = f('name', 120), email = f('email', 200), phone = f('phone', 40), link = f('link', 300), note = f('note', 4000);
  if (!/^[0-9a-f-]{36}$/i.test(jobId) || !name || email.length < 5 || !email.includes('@') || formData.get('consent') !== 'yes') return { ok: false, error: 'Please check your details and try again.' };
  const supabase = await createClient();
  let cv_path: string | null = null;
  const file = formData.get('cv');
  if (file instanceof File && file.size > 0) {
    const ext = file.name.toLowerCase().endsWith('.docx') ? 'docx' : file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : '';
    if (!ext || file.size > 5 * 1024 * 1024) return { ok: false, error: 'The CV must be a PDF or DOCX file up to 5 MB.' };
    cv_path = `${jobId}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from('applications').upload(cv_path, file, { contentType: file.type || undefined });
    if (up.error) return { ok: false, error: 'The CV could not be uploaded. Please try again.' };
  }
  const { error } = await supabase.from('job_applications').insert({ job_id: jobId, name, email, phone: phone || null, link: link || null, cover_note: note || null, cv_path, consent: true });
  return error ? { ok: false, error: 'Your application could not be sent. Please try again.' } : { ok: true };
}
