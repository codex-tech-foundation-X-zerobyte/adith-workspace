import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import DepartmentsView from '@/components/ws/DepartmentsView';
import { departmentGroups, sharedServices } from '@/lib/departmentsData';
import { addDepartment } from '@/app/departments-actions';

export default async function CompanyDepartments({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ added?: string; error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const [groups, shared, { data: admin }] = await Promise.all([departmentGroups(company.id), sharedServices(), supabase.rpc('is_company_admin', { cid: company.id })]);
  return (
    <DepartmentsView scopeLabel={company.name} groups={groups} shared={shared}>
      {admin && (
        <details className="npd" open={!!sp.error || !!sp.added}>
          <summary className="pb pri">Add department</summary>
          <form action={addDepartment.bind(null, `/c/${slug}/departments`, company.id)} style={{ display: 'grid', gap: 10 }}>
            <label className="mono mut" htmlFor="dn">Department name</label>
            <input id="dn" name="name" required minLength={2} maxLength={80} placeholder="Engineering" />
            <button className="pb pri" type="submit">Add</button>
            {sp.added && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Department added.</p>}
            {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>{sp.error === 'dup' ? 'This company already has that department.' : 'That did not work. Check your access.'}</p>}
          </form>
        </details>)}
    </DepartmentsView>
  );
}
