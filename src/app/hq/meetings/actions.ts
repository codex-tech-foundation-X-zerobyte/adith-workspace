'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

// HQ starts a meeting and goes straight into the room. The host can be one
// company, or the general ADITH group: a general group meeting belongs to
// the whole group, every ADITH staff member can see and join it, and only
// HQ can create one (row security enforces all of that).
export async function startHqMeeting(formData: FormData) {
  const host = String(formData.get('company_id') ?? ''), title = String(formData.get('title') ?? '').trim().slice(0, 160);
  const general = host === 'general';
  if (!general && !/^[0-9a-f-]{36}$/i.test(host)) redirect('/hq/meetings?error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const access = formData.get('open') === 'yes' ? 'signed_in' : 'staff';
  const { data, error } = await supabase.from('meetings').insert({
    company_id: general ? null : host, scope: general ? 'general' : 'company',
    title: title.length >= 3 ? title : general ? 'General group meeting' : 'Quick meeting',
    starts_at: new Date().toISOString(), duration_min: 60, created_by: user.id, join_access: access,
  }).select('room_code').single();
  redirect(error || !data ? '/hq/meetings?error=1' : `/meet/${data.room_code}`);
}

// Schedule a general group meeting (or a company one) for later. The time is
// typed in the person's own time zone, like company scheduling.
export async function scheduleHqMeeting(formData: FormData) {
  const host = String(formData.get('company_id') ?? ''), title = String(formData.get('title') ?? '').trim().slice(0, 160);
  const general = host === 'general';
  const local = String(formData.get('starts') ?? ''), offsetMin = Number(formData.get('tzoffset'));
  const duration = Number(String(formData.get('duration') ?? '60'));
  const startsAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) && Number.isFinite(offsetMin) && Math.abs(offsetMin) <= 840
    ? new Date(Date.parse(`${local}:00Z`) + offsetMin * 60000).toISOString() : null;
  if ((!general && !/^[0-9a-f-]{36}$/i.test(host)) || title.length < 3 || !startsAt || !(duration >= 5 && duration <= 720)) {
    redirect('/hq/meetings?error=1');
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await supabase.from('meetings').insert({
    company_id: general ? null : host, scope: general ? 'general' : 'company', title,
    starts_at: startsAt, duration_min: Math.round(duration), created_by: user.id,
    join_access: formData.get('open') === 'yes' ? 'signed_in' : 'staff',
  });
  redirect(error ? '/hq/meetings?error=1' : '/hq/meetings?saved=1');
}
