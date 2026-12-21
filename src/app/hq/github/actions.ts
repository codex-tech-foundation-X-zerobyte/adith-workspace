'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/access';
import { GITHUB_ORG, parseRepo } from '@/lib/github';

// Assigning an organisation repository to a company writes the same
// github_repositories connection the company's Repositories tool reads, so
// the repo appears there for that company's developers. Access rules:
// HQ only (the /hq layout already refuses everyone else, and this re-checks);
// a read-only co-founder cannot change another company's connections — the
// write check below says so plainly and the database guard (0055) enforces
// it even if this check is bypassed. Workers and clients never reach here.
const back = (ok: boolean, msg: string) =>
  redirect(`/hq/github?${ok ? 'saved' : 'error'}=${encodeURIComponent(msg)}`);

async function hq() {
  const a = await getAccess();
  if (!a) redirect('/login');
  if (!a.isHq) redirect('/workspace');
  return a;
}

export async function assignOrgRepo(f: FormData) {
  const a = await hq();
  const repo = parseRepo(String(f.get('repo') ?? ''));
  const company = String(f.get('company_id') ?? '').trim() || null;
  const branch = String(f.get('branch') ?? '').trim().slice(0, 200) || 'main';
  if (!repo || !repo.toLowerCase().startsWith(`${GITHUB_ORG}/`))
    back(false, 'Only repositories from the ADITH HQ organisation can be assigned here.');
  if (company && !a.writeIds.has(company))
    back(false, 'You are read-only in that company, so you cannot change its repository connections. Ask that company\u2019s owner to assign it, or to grant you write access.');
  const supabase = await createClient();
  const { error } = await supabase.from('github_repositories').upsert(
    { company_id: company, repo, branch, access_level: 'read', connected_by: a.user.id, last_synced_at: new Date().toISOString() },
    { onConflict: 'company_id,repo' },
  );
  revalidatePath('/hq/github');
  revalidatePath('/hq/settings');
  const name = company ? a.companies.find((c) => c.id === company)?.name ?? 'that company' : 'ADITH HQ';
  back(!error, error
    ? 'That assignment was refused. Check your access to the company and try again.'
    : `${repo} is now connected to ${name}. It appears in that company\u2019s Repositories tool.`);
}

export async function unassignOrgRepo(id: string) {
  const a = await hq();
  const supabase = await createClient();
  const { data: row } = await supabase.from('github_repositories')
    .select('id, repo, company_id').eq('id', id).maybeSingle();
  if (!row) back(false, 'That connection no longer exists.');
  if (row!.company_id && !a.writeIds.has(row!.company_id))
    back(false, 'You are read-only in that company, so you cannot change its repository connections.');
  const { data, error } = await supabase.from('github_repositories')
    .delete().eq('id', id).select('id');
  revalidatePath('/hq/github');
  revalidatePath('/hq/settings');
  back(!error && !!data?.length, error || !data?.length
    ? 'Removing that connection was refused.'
    : `${row!.repo} is no longer connected there. The repository itself on GitHub is untouched.`);
}
