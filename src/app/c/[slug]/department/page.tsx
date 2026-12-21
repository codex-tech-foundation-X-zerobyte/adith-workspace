import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import { myPlacement } from '@/lib/myDepartments';
import { TOOLS, TOOL_BY_KEY, toolHref } from '@/lib/departmentTools';
import { PageHead, initials } from '@/components/ws/Bits';
import { placeInDepartment, removeFromDepartment, setDepartmentTools } from '@/app/department-actions';

// My department: the department-customized workspace (Codex model). The
// primary department opens first; switcher chips when placed in several.
// Tools are this department's tool set, members carry admin badges, and a
// department admin (or company admin/HQ) manages placement and tools here.
export default async function DepartmentHome({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ d?: string; denied?: string; saved?: string; error?: string; msg?: string }>;
}) {
  const [{ slug }, sp, a] = await Promise.all([params, searchParams, getAccess()]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company || !a) notFound();
  const base = `/c/${slug}`;
  const placement = await myPlacement(company.id, a.user.id, a.isHq);
  const [{ data: allDepts }, { data: companyAdmin }] = await Promise.all([
    supabase.from('departments').select('id, name, slug, description, tagline, tools').eq('company_id', company.id).order('name'),
    supabase.rpc('is_company_admin', { cid: company.id }),
  ]);
  const depts = allDepts ?? [];
  const mine = new Map(placement.departments.map((d) => [d.id, d]));
  const selected = depts.find((d) => d.id === sp.d) ?? depts.find((d) => d.id === placement.departments[0]?.id) ?? null;
  const deniedTool = sp.denied ? TOOL_BY_KEY.get(sp.denied) : undefined;

  const banner = (
    <>
      {deniedTool && <div className="gl cd" role="alert" style={{ borderColor: 'var(--no)', marginBottom: 16 }}>
        <b>{deniedTool.label} is not part of your department.</b>
        <span className="mut"> Your workspace shows the tools your department uses. Ask your department admin or a company admin if you need {deniedTool.label}.</span></div>}
      {sp.saved && <p role="status" style={{ color: 'var(--ac)' }}>Saved. Placement and tools are live now.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.msg || 'That did not work. Check your access.'}</p>}
    </>
  );
  const switcher = placement.departments.length > 1 && (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 8px 16px' }}>
      <span className="mono mut" style={{ alignSelf: 'center' }}>Your departments</span>
      {placement.departments.map((d) => (
        <Link key={d.id} href={`${base}/department?d=${d.id}`} className="chip"
          style={{ textDecoration: 'none', padding: '7px 13px', fontSize: 12, background: selected?.id === d.id ? 'var(--ac)' : undefined, color: selected?.id === d.id ? 'var(--acink)' : undefined }}>
          {d.name}{d.isPrimary ? ' · primary' : ''}{d.isAdmin ? ' · admin' : ''}
        </Link>))}
    </div>
  );

  if (!selected || (!mine.has(selected.id) && !companyAdmin)) {
    return (<>
      <PageHead title="My department" sub={`Your place in ${company.name}.`} />
      {banner}{switcher}
      <div className="gl cd mut stg">{placement.departments.length === 0
        ? 'You have not been assigned to a department yet. A company admin can place you from People or Users and access; until then your workspace stays as it is.'
        : "You're not in that department. You can only open departments you belong to."}</div>
    </>);
  }

  const canManage = !!companyAdmin || !!mine.get(selected.id)?.isAdmin;
  const [{ data: junction }, { data: roster }, { data: tasks }] = await Promise.all([
    supabase.from('membership_departments').select('membership_id, department_id, is_admin, is_primary').eq('department_id', selected.id),
    supabase.rpc('department_roster', { cid: company.id }),
    supabase.from('tasks').select('id, title, status, priority, assignee_id, due_date').eq('company_id', company.id).eq('department_id', selected.id).order('due_date', { ascending: true, nullsFirst: false }).limit(50),
  ]);
  type Roster = { membership_id: string; user_id: string; role: string; name: string; email: string | null; job_title: string | null };
  const staff = ((roster ?? []) as Roster[]).map((r) => ({ id: r.membership_id, user_id: r.user_id, role: r.role, name: r.name, job: r.job_title ?? '' }));
  const nameOf = (uid: string | null) => staff.find((m) => m.user_id === uid)?.name ?? 'Colleague';
  const jByMem = new Map((junction ?? []).map((j) => [j.membership_id as string, j]));
  const members = staff.filter((m) => jByMem.has(m.id))
    .map((m) => ({ ...m, j: jByMem.get(m.id)! }))
    .sort((x, y) => Number(y.j.is_admin) - Number(x.j.is_admin) || x.name.localeCompare(y.name));
  const candidates = staff.filter((m) => !jByMem.has(m.id));
  const tools = (Array.isArray(selected.tools) ? selected.tools as string[] : []).filter((k) => TOOL_BY_KEY.has(k) && k !== 'department');
  const back = `${base}/department?d=${selected.id}`;
  const openTasks = (tasks ?? []).filter((t) => t.status !== 'done');

  return (<>
    <PageHead title={selected.name} sub={selected.tagline || selected.description || `Your department in ${company.name}.`}
      right={mine.get(selected.id)?.isAdmin ? <span className="chip" style={{ padding: '7px 13px', fontSize: 12 }}>Department admin</span> : undefined} />
    {banner}{switcher}

    <div className="stg" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 16 }}>
      {tools.map((k) => { const t = TOOL_BY_KEY.get(k)!; return (
        <Link key={k} href={toolHref(base, k)} className="gl cd" style={{ textDecoration: 'none', color: 'inherit', minWidth: 0 }}>
          <div style={{ fontSize: 17 }}>{t.label}</div>
          <p className="mut" style={{ fontSize: 13, lineHeight: 1.55, margin: '8px 0 0' }}>{t.sub}</p>
        </Link>); })}
    </div>

    <div className="stg" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))', gap: 16, marginTop: 16, alignItems: 'start' }}>
      <section className="gl cd" style={{ minWidth: 0 }}>
        <div className="mono mut">Team · {members.length}</div>
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {members.map((m) => (
            <div key={m.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
              <span className="av">{initials(m.name)}</span>
              <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                <div>{m.name} {m.j.is_admin && <span className="chip">Department admin</span>} {m.j.is_primary && <span className="chip">Primary</span>}</div>
                <div className="mut" style={{ fontSize: 12 }}>{m.job || m.role.replace('_', ' ')}</div>
              </div>
              {canManage && (
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <form action={placeInDepartment.bind(null, back)}>
                    <input type="hidden" name="membership_id" value={m.id} /><input type="hidden" name="department_id" value={selected.id} />
                    {m.j.is_primary && <input type="hidden" name="is_primary" value="1" />}
                    {!m.j.is_admin && <input type="hidden" name="is_admin" value="1" />}
                    <button className="pb" type="submit" style={{ height: 34, padding: '0 14px', fontSize: 13 }}>{m.j.is_admin ? 'Remove admin' : 'Make admin'}</button>
                  </form>
                  {!m.j.is_primary && (
                    <form action={placeInDepartment.bind(null, back)}>
                      <input type="hidden" name="membership_id" value={m.id} /><input type="hidden" name="department_id" value={selected.id} />
                      <input type="hidden" name="is_primary" value="1" />{m.j.is_admin && <input type="hidden" name="is_admin" value="1" />}
                      <button className="pb" type="submit" style={{ height: 34, padding: '0 14px', fontSize: 13 }}>Make primary</button>
                    </form>)}
                  <form action={removeFromDepartment.bind(null, back)}>
                    <input type="hidden" name="membership_id" value={m.id} /><input type="hidden" name="department_id" value={selected.id} />
                    <button className="pb" type="submit" style={{ height: 34, padding: '0 14px', fontSize: 13, color: 'var(--no)' }}>Remove</button>
                  </form>
                </span>)}
            </div>))}
          {members.length === 0 && <p className="mut" style={{ margin: 0 }}>Nobody is placed in this department yet.</p>}
        </div>
        {canManage && candidates.length > 0 && (
          <form action={placeInDepartment.bind(null, back)} style={{ display: 'grid', gap: 10, marginTop: 20 }}>
            <label className="mono mut" htmlFor="add-person">Add a person to {selected.name}</label>
            <select id="add-person" name="membership_id" required style={{ width: '100%' }}>
              {candidates.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.role.replace('_', ' ')}</option>)}
            </select>
            <input type="hidden" name="department_id" value={selected.id} />
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" name="is_admin" value="1" style={{ width: 18, height: 18 }} /> Department admin of {selected.name}
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" name="is_primary" value="1" style={{ width: 18, height: 18 }} /> Make this their primary department
            </label>
            <button className="pb pri" type="submit">Add to department</button>
          </form>)}
      </section>

      <section className="gl cd" style={{ minWidth: 0 }}>
        <div className="mono mut">Department tasks · {openTasks.length} open</div>
        <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
          {(tasks ?? []).slice(0, 12).map((t) => (
            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ minWidth: 0 }}>{t.title}<span className="mut" style={{ fontSize: 12 }}> · {nameOf(t.assignee_id)}</span></span>
              <span className="chip">{t.status}</span>
            </div>))}
          {(tasks ?? []).length === 0 && <p className="mut" style={{ margin: 0 }}>No tasks are tagged to this department yet. Tag a task with this department and it shows here, visible to this team.</p>}
        </div>
        <Link href={`${base}/tasks`} className="pb" style={{ marginTop: 18, textDecoration: 'none' }}>Open tasks</Link>
      </section>
    </div>

    {canManage && (
      <details className="gl cd stg" style={{ marginTop: 16 }}>
        <summary style={{ cursor: 'pointer', fontSize: 15 }}>Department tools — what {selected.name} members can open</summary>
        <form action={setDepartmentTools.bind(null, back)} style={{ marginTop: 16 }}>
          <input type="hidden" name="department_id" value={selected.id} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 10 }}>
            {TOOLS.filter((t) => t.key !== 'department').map((t) => (
              <label key={t.key} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                <input type="checkbox" name="tools" value={t.key} defaultChecked={tools.includes(t.key) || t.key === 'overview'} style={{ width: 18, height: 18 }} /> {t.label}
              </label>))}
          </div>
          <p className="mut" style={{ fontSize: 13 }}>Members placed in several departments get the combined tools. Company admins and HQ always see everything.</p>
          <button className="pb pri" type="submit">Save tools</button>
        </form>
      </details>)}
  </>);
}
