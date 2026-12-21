import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type CompanyLite = { id: string; slug: string; name: string; accent: string };

// Who is signed in, are they HQ, and which companies can they see / write in?
// Cached per request and fetched in parallel: this runs on every workspace
// page, so sequential round-trips to Supabase made the whole app feel slow.
// Access model (Batch B): HQ co-founders READ every company, but write only
// where they are staff or the company owner granted read+write. The database
// enforces it (migration 0055); writeIds/readOnlyIds let the UI say so.
export const getAccess = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: mem }, { data: companies }, { data: grants }] = await Promise.all([
    supabase.from('memberships').select('company_id, role').eq('user_id', user.id),
    supabase.from('companies').select('id, slug, name, accent').order('slug'),
    supabase.from('company_write_grants').select('company_id').eq('user_id', user.id).is('revoked_at', null),
  ]);
  const all = (companies ?? []) as CompanyLite[];
  const rows = mem ?? [];
  const isHq = rows.some((m) => m.company_id === null);
  const clientIds = new Set(rows.filter((m) => m.role === 'client').map((m) => m.company_id));
  const staffIds = new Set(rows.filter((m) => m.company_id && m.role !== 'client' && m.role !== 'vendor').map((m) => m.company_id));
  const writeIds = new Set<string>([
    ...rows.filter((m) => m.company_id && ['company_admin', 'manager', 'member'].includes(m.role)).map((m) => m.company_id as string),
    ...(grants ?? []).map((g) => g.company_id as string),
  ]);
  const adminIds = new Set(rows.filter((m) => m.company_id && m.role === 'company_admin').map((m) => m.company_id as string));
  return {
    user, isHq, isGroupOwner: rows.some((m) => m.company_id === null && m.role === 'group_owner'), companies: all,
    memberships: rows, writeIds, adminIds,
    readOnlyIds: new Set(all.filter((c) => isHq && !writeIds.has(c.id)).map((c) => c.id)),
    // HQ (co-founders) can enter every company to view; their own company_admin row marks their main company.
    staff: isHq ? all : all.filter((c) => staffIds.has(c.id)), clients: all.filter((c) => clientIds.has(c.id)),
  };
});
