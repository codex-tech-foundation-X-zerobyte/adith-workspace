import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type CompanyLite = { id: string; slug: string; name: string; accent: string };

// Who is signed in, are they HQ, and which companies can they see?
// Cached per request and fetched in parallel: this runs on every workspace
// page, so sequential round-trips to Supabase made the whole app feel slow.
export const getAccess = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: mem }, { data: companies }] = await Promise.all([
    supabase.from('memberships').select('company_id, role').eq('user_id', user.id),
    supabase.from('companies').select('id, slug, name, accent').order('slug'),
  ]);
  const all = (companies ?? []) as CompanyLite[];
  const rows = mem ?? [];
  const clientIds = new Set(rows.filter((m) => m.role === 'client').map((m) => m.company_id));
  const staffIds = new Set(rows.filter((m) => m.company_id && m.role !== 'client' && m.role !== 'vendor').map((m) => m.company_id));
  return {
    user, isHq: rows.some((m) => m.company_id === null), isGroupOwner: rows.some((m) => m.company_id === null && m.role === 'group_owner'), companies: all,
    // HQ (co-founders) can enter every company; their own company_admin row marks their main company.
    staff: rows.some((m) => m.company_id === null) ? all : all.filter((c) => staffIds.has(c.id)), clients: all.filter((c) => clientIds.has(c.id)),
  };
});
