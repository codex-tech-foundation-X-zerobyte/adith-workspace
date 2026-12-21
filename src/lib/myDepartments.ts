import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { ALWAYS_TOOLS } from '@/lib/departmentTools';

export type MyDepartment = {
  id: string; name: string; slug: string | null; description: string | null;
  tagline: string | null; tools: string[]; isAdmin: boolean; isPrimary: boolean;
  membershipId: string;
};

// The signed-in person's placement in one company, and whether department
// gating applies to them there. Gating applies only to member/manager roles
// WITH at least one department; HQ and company_admin always have full access,
// and a person with no department keeps the access they had before.
export const myPlacement = cache(async (companyId: string, userId: string, isHq: boolean) => {
  const supabase = await createClient();
  const [{ data: mem }, { data: rows }] = await Promise.all([
    supabase.from('memberships').select('id, role').eq('user_id', userId).eq('company_id', companyId),
    supabase.from('membership_departments')
      .select('membership_id, department_id, is_admin, is_primary, departments(id, name, slug, description, tagline, tools, company_id)')
      .order('is_primary', { ascending: false }),
  ]);
  const myMemIds = new Set((mem ?? []).map((m) => m.id as string));
  const role = (mem ?? [])[0]?.role as string | undefined;
  type Row = { membership_id: string; department_id: string; is_admin: boolean; is_primary: boolean;
    departments: { id: string; name: string; slug: string | null; description: string | null; tagline: string | null; tools: string[] | null; company_id: string } | { id: string; name: string; slug: string | null; description: string | null; tagline: string | null; tools: string[] | null; company_id: string }[] | null };
  const departments: MyDepartment[] = ((rows ?? []) as unknown as Row[])
    .filter((r) => myMemIds.has(r.membership_id))
    .map((r) => {
      const d = Array.isArray(r.departments) ? r.departments[0] : r.departments;
      return d && d.company_id === companyId ? {
        id: d.id, name: d.name, slug: d.slug, description: d.description, tagline: d.tagline,
        tools: Array.isArray(d.tools) ? d.tools : [], isAdmin: !!r.is_admin,
        isPrimary: !!r.is_primary, membershipId: r.membership_id,
      } : null;
    })
    .filter((x): x is MyDepartment => !!x)
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name));
  const tools = new Set<string>(ALWAYS_TOOLS);
  for (const d of departments) for (const t of d.tools) tools.add(t);
  const gated = !isHq && (role === 'member' || role === 'manager') && departments.length > 0;
  return { role, departments, tools, gated, membershipId: (mem ?? [])[0]?.id as string | undefined };
});
