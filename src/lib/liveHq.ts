import 'server-only';
import { createClient } from '@/lib/supabase/server';
export async function asHq() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: hq } = await supabase.rpc('is_hq');
  if (!hq) return null;
  const { data: prof } = await supabase.from('profiles').select('full_name, avatar_url').eq('id', user.id).maybeSingle();
  return { supabase, user, name: prof?.full_name?.trim() || 'ADITH host', avatar: (prof?.avatar_url as string | null) ?? null };
}
