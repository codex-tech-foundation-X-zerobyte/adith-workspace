import { getAccess } from '@/lib/access';
import DepartmentsView from '@/components/ws/DepartmentsView';
import { departmentGroups, sharedServices } from '@/lib/departmentsData';
import { addDepartment } from '@/app/departments-actions';

export default async function HqDepartments({ searchParams }: { searchParams: Promise<{ added?: string; error?: string }> }) {
  const [sp, a, groups, shared] = await Promise.all([searchParams, getAccess(), departmentGroups(), sharedServices()]);
  return (
    <DepartmentsView scopeLabel="the group" groups={groups} shared={shared}>
      <details className="npd" open={!!sp.error || !!sp.added}>
        <summary className="pb pri">Add department</summary>
        <form action={addDepartment.bind(null, '/hq/departments', null)} style={{ display: 'grid', gap: 10 }}>
          <label className="mono mut" htmlFor="dc">Company</label>
          <select id="dc" name="company" required>{(a?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <label className="mono mut" htmlFor="dn">Department name</label>
          <input id="dn" name="name" required minLength={2} maxLength={80} placeholder="Engineering" />
          <button className="pb pri" type="submit">Add</button>
          {sp.added && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Department added.</p>}
          {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>{sp.error === 'dup' ? 'That company already has this department.' : 'That did not work. Check your access.'}</p>}
        </form>
      </details>
    </DepartmentsView>
  );
}
