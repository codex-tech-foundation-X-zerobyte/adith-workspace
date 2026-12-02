import { createClient } from '@/lib/supabase/server';

export type CompanyLite = { id: string; slug: string; name: string; accent: string };

// Who is signed in, are they HQ, and which companies can they see?
// The database (row level security) decides; we only ask it.
export async function getAccess() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: hqRows } = await supabase.from('memberships').select('id').eq('user_id', user.id).is('company_id', null).limit(1);
  const { data: companies } = await supabase.from('companies').select('id, slug, name, accent').order('slug');
  const { data: mem } = await supabase.from('memberships').select('company_id, role').eq('user_id', user.id).not('company_id', 'is', null);
  const all = (companies ?? []) as CompanyLite[];
  const clientIds = new Set((mem ?? []).filter((m) => m.role === 'client').map((m) => m.company_id));
  const staffIds = new Set((mem ?? []).filter((m) => m.role !== 'client' && m.role !== 'vendor').map((m) => m.company_id));
  return {
    user, isHq: (hqRows?.length ?? 0) > 0, companies: all,
    staff: all.filter((c) => staffIds.has(c.id)), clients: all.filter((c) => clientIds.has(c.id)),
  };
}
