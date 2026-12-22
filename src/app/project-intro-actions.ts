'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max);

// Save a project introduction. RLS decides who may write (owning company, or
// HQ for a general project); the DB trigger keeps display names honest and
// reserves landing publication for the group owner.
export async function saveProjectIntroduction(back: string, projectId: string, formData: FormData) {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) redirect(`${back}?error=1`);
  const visibility = text(formData, 'visibility', 20) === 'hq' ? 'hq' : 'private';
  const landingRaw = text(formData, 'landing_status', 20);
  const landing_status = ['none', 'pending', 'published', 'rejected'].includes(landingRaw) ? landingRaw : 'none';
  const pct = Math.min(100, Math.max(0, Math.round(Number(formData.get('progress_percent') ?? 0) || 0)));
  const summary = text(formData, 'summary', 600);
  if (!summary) redirect(`${back}?error=1`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`${back}?error=1`);
  const { error } = await supabase.from('project_introductions').upsert({
    project_id: projectId,
    project_name: 'Project', company_name: 'ADITH HQ', // replaced by DB trigger from the project row
    summary,
    problem: text(formData, 'problem', 2000),
    audience: text(formData, 'audience', 600),
    roadmap: text(formData, 'roadmap', 4000),
    progress_percent: pct,
    progress_note: text(formData, 'progress_note', 1000),
    lead_name: text(formData, 'lead_name', 140),
    team: text(formData, 'team', 1000),
    visibility, landing_status, created_by: user.id,
  }, { onConflict: 'project_id' });
  revalidatePath(back); revalidatePath('/hq/projects'); revalidatePath('/work');
  redirect(`${back}${error ? '?error=1' : '?intro=1'}`);
}
