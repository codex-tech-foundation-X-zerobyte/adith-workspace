import { createClient } from '@/lib/supabase/server';

export type ClientRow = { id: string; userId: string; companyId: string; name: string; email: string; company: string; accent: string; slug: string; since: string; clientId: string; disabled: boolean };
export type ClientPreview = {
  projects: { id: string; name: string; status: string; done: number; total: number }[];
  files: { id: string; title: string }[];
  latest: { id: string; title: string; status: string; when: string } | null;
};
type Co = { name: string; accent: string; slug: string };
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] : x) ?? null;

// People with the client role, optionally for one company.
export async function clientRows(companyId?: string): Promise<ClientRow[]> {
  const supabase = await createClient();
  let q = supabase.from('memberships').select('id, user_id, company_id, created_at, companies(name, accent, slug)').eq('role', 'client').order('created_at', { ascending: false }).limit(200);
  if (companyId) q = q.eq('company_id', companyId);
  const { data: ms } = await q;
  const ids = Array.from(new Set<string>((ms ?? []).map((m) => m.user_id as string)));
  const [{ data: ps }, { data: cids }] = await Promise.all([
    ids.length ? supabase.from('profiles').select('id, full_name, email').in('id', ids) : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string | null }[] }),
    ids.length ? supabase.from('client_ids').select('user_id, client_id, status').in('user_id', ids) : Promise.resolve({ data: [] as { user_id: string; client_id: string; status: string }[] }),
  ]);
  const p = new Map((ps ?? []).map((x) => [x.id as string, x]));
  const cidOf = new Map((cids ?? []).map((x) => [x.user_id as string, x]));
  return (ms ?? []).map((m) => {
    const c = one(m.companies as Co | Co[] | null), pr = p.get(m.user_id as string);
    const ci = cidOf.get(m.user_id as string); return { id: m.id, userId: m.user_id, companyId: m.company_id, name: pr?.full_name || pr?.email || 'Client', email: pr?.email ?? '', company: c?.name ?? '', accent: c?.accent ?? 'var(--ac)', slug: c?.slug ?? '', since: m.created_at, clientId: ci?.client_id ?? '', disabled: ci?.status === 'disabled' };
  });
}

// What a client of this company sees: the projects and documents marked client-visible, plus this client's latest request.
export async function clientPreview(c: ClientRow): Promise<ClientPreview> {
  const supabase = await createClient();
  const [{ data: ps }, { data: docs }, { data: rq }] = await Promise.all([
    supabase.rpc('client_portal_projects', { cid: c.companyId }),
    supabase.from('documents').select('id, title').eq('company_id', c.companyId).eq('client_visible', true).order('created_at', { ascending: false }).limit(6),
    supabase.from('client_requests').select('id, title, status, created_at').eq('company_id', c.companyId).eq('requested_by', c.userId).order('created_at', { ascending: false }).limit(1),
  ]);
  const r = (rq ?? [])[0];
  return {
    projects: ((ps ?? []) as { id: string; name: string; status: string; tasks_done: number; tasks_total: number }[]).slice(0, 8).map((p) => ({ id: p.id, name: p.name, status: p.status, done: p.tasks_done, total: p.tasks_total })),
    files: (docs ?? []).map((d) => ({ id: d.id as string, title: d.title as string })),
    latest: r ? { id: r.id, title: r.title, status: r.status, when: r.created_at } : null,
  };
}
