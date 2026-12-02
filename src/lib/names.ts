import { createClient } from '@/lib/supabase/server';

// id -> display name for the people in one company (the database only answers for staff of that company)
export async function staffNames(companyId: string) {
  const { data } = await (await createClient()).rpc('company_staff_names', { cid: companyId });
  return new Map<string, string>(((data ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
}

export const when = (iso: string) =>
  new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
