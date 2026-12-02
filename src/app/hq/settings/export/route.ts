import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// HQ only. Everything is read with the caller's own permissions, so nothing leaks beyond what they can already see.
export async function GET() {
  const supabase = await createClient();
  const { data: hq } = await supabase.rpc('is_hq');
  if (!hq) return new NextResponse('Not allowed', { status: 403 });
  const q = async (t: string, cols: string) => (await supabase.from(t).select(cols).limit(50000)).data ?? [];
  const body = {
    exported_at: new Date().toISOString(),
    companies: await q('companies', 'id, slug, name, accent, created_at'), departments: await q('departments', 'id, company_id, name'),
    memberships: await q('memberships', 'id, user_id, company_id, department_id, role, created_at'), projects: await q('projects', 'id, company_id, name, status, created_at'),
    tasks: await q('tasks', 'id, project_id, company_id, title, status, assignee_id, due_date'), meetings: await q('meetings', 'id, company_id, title, starts_at'),
    documents: await q('documents', 'id, company_id, title, created_at'),
  };
  return new NextResponse(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="adith-export-${new Date().toISOString().slice(0, 10)}.json"` } });
}
