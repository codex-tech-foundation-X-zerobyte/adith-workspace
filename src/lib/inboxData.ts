import { createClient } from '@/lib/supabase/server';

export type InboxKind = 'Approval' | 'Request' | 'Message' | 'Application';
export type InboxItem = {
  key: string; kind: InboxKind; filter: 'Approvals' | 'Requests' | 'Messages'; title: string; preview: string; when: string;
  from: string; email?: string; company: string; accent: string; body: string; attention: boolean;
  approvalId?: string; status?: string; note?: string; href?: string; cv?: string; extra?: string;
};
type Co = { id: string; name: string; accent: string; slug: string };

const clip = (s: string, n = 70) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// One list from the four places that need a person at HQ: approvals, client requests, public contact messages and job applications.
// There is no @mention feature in the app yet, so there is no Mentions group.
export async function inboxItems(): Promise<InboxItem[]> {
  const supabase = await createClient();
  const week = new Date(Date.now() - 7 * 86400000).toISOString();
  const [{ data: cos }, { data: aps }, { data: rqs }, { data: msgs }, { data: apps }, { data: jobs }] = await Promise.all([
    supabase.from('companies').select('id, name, accent, slug'),
    supabase.from('approvals').select('id, company_id, title, details, status, requested_by, decision_note, decided_at, created_at').order('created_at', { ascending: false }).limit(80),
    supabase.from('client_requests').select('id, company_id, title, body, status, requested_by, created_at').neq('status', 'closed').order('created_at', { ascending: false }).limit(60),
    supabase.from('contact_messages').select('id, name, email, message, topic, company_id, created_at').order('created_at', { ascending: false }).limit(60),
    supabase.from('job_applications').select('id, job_id, name, email, phone, link, cover_note, cv_path, created_at').order('created_at', { ascending: false }).limit(60),
    supabase.from('job_openings').select('id, title, company_id'),
  ]);
  const co = new Map<string, Co>((cos ?? []).map((c) => [c.id as string, c as Co]));
  const job = new Map<string, { title: string; company_id: string }>((jobs ?? []).map((j) => [j.id as string, j as { title: string; company_id: string }]));
  const uids = Array.from(new Set<string>([...(aps ?? []), ...(rqs ?? [])].map((r) => r.requested_by as string)));
  const { data: profs } = uids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', uids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map<string, string>((profs ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'Colleague') as string]));
  const c = (id: string | null) => (id ? co.get(id) : undefined);
  const out: InboxItem[] = [];
  for (const a of aps ?? []) {
    if (a.status !== 'pending' && !(a.decided_at && a.decided_at >= week)) continue;
    const k = c(a.company_id as string);
    out.push({ key: `a-${a.id}`, kind: 'Approval', filter: 'Approvals', title: a.title, preview: `${who.get(a.requested_by as string) ?? 'Colleague'} asked for approval`, when: a.created_at, from: who.get(a.requested_by as string) ?? 'Colleague', company: k?.name ?? '', accent: k?.accent ?? 'var(--ac)', body: a.details || 'No further details were given.', attention: a.status === 'pending', approvalId: a.id, status: a.status, note: a.decision_note ?? undefined });
  }
  for (const r of rqs ?? []) {
    const k = c(r.company_id as string);
    out.push({ key: `r-${r.id}`, kind: 'Request', filter: 'Requests', title: r.title, preview: `${who.get(r.requested_by as string) ?? 'Client'} sent a request`, when: r.created_at, from: who.get(r.requested_by as string) ?? 'Client', company: k?.name ?? '', accent: k?.accent ?? 'var(--ac)', body: r.body || 'No further details were given.', attention: r.status === 'open', status: r.status, href: k ? `/c/${k.slug}/requests/${r.id}` : undefined });
  }
  for (const m of msgs ?? []) {
    const k = c(m.company_id as string | null);
    out.push({ key: `m-${m.id}`, kind: 'Message', filter: 'Messages', title: m.topic ? `${m.topic}: ${m.name}` : `Message from ${m.name}`, preview: clip(m.message), when: m.created_at, from: m.name, email: m.email, company: k?.name ?? 'Group', accent: k?.accent ?? 'var(--ac)', body: m.message, attention: false });
  }
  for (const p of apps ?? []) {
    const j = job.get(p.job_id as string), k = c(j?.company_id ?? null);
    const extra = [p.phone && `Phone ${p.phone}`, p.link && `Link ${p.link}`].filter(Boolean).join(' · ');
    out.push({ key: `p-${p.id}`, kind: 'Application', filter: 'Messages', title: `Application: ${j?.title ?? 'Open role'}`, preview: `${p.name} applied`, when: p.created_at, from: p.name, email: p.email, company: k?.name ?? '', accent: k?.accent ?? 'var(--ac)', body: p.cover_note || 'No cover note.', attention: false, cv: p.cv_path ?? undefined, extra: extra || undefined });
  }
  return out.sort((a, b) => b.when.localeCompare(a.when));
}

export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} d`;
}
