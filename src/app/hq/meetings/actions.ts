'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

// HQ starts a meeting for any company and goes straight into the room.
export async function startHqMeeting(formData: FormData) {
  const company = String(formData.get('company_id') ?? ''), title = String(formData.get('title') ?? '').trim().slice(0, 160);
  if (!/^[0-9a-f-]{36}$/i.test(company)) redirect('/hq/meetings?error=1');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data, error } = await supabase.from('meetings').insert({ company_id: company, title: title.length >= 3 ? title : 'Quick meeting', starts_at: new Date().toISOString(), duration_min: 60, created_by: user.id, join_access: formData.get('open') === 'yes' ? 'signed_in' : 'staff' }).select('room_code').single();
  redirect(error || !data ? '/hq/meetings?error=1' : `/meet/${data.room_code}`);
}
