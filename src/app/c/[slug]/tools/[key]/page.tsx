import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import { myPlacement } from '@/lib/myDepartments';
import { SPECIALIST_BY_KEY } from '@/lib/departmentToolCatalog';
import { PageHead, StatRow, initials } from '@/components/ws/Bits';
import DepartmentUtility from '@/components/ws/DepartmentUtility';
import {
  createDepartmentRecord, updateDepartmentRecord, deleteDepartmentRecord,
} from '@/app/department-tool-actions';
import ConfirmDelete from '@/components/ws/ConfirmDelete';

// One specialist department tool (Codex model): records tools list/create/
// move department_records scoped to the department; utility tools run real
// utilities; repositories reads the company's connected GitHub repos.
// Access: a member of a department carrying this tool, or company_admin/HQ.
// The layout guard already refused gated members outside the tool union;
// this page re-checks against the actual department, and RLS is the floor.
export default async function DepartmentToolPage({ params, searchParams }: {
  params: Promise<{ slug: string; key: string }>;
  searchParams: Promise<{ d?: string; saved?: string; error?: string; msg?: string }>;
}) {
  const [{ slug, key }, sp, a] = await Promise.all([params, searchParams, getAccess()]);
  const tool = SPECIALIST_BY_KEY.get(key);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company || !a || !tool) notFound();
  const base = `/c/${slug}`;
  const placement = await myPlacement(company.id, a.user.id, a.isHq);
  const [{ data: allDepts }, { data: companyAdmin }] = await Promise.all([
    supabase.from('departments').select('id, name, slug, tools').eq('company_id', company.id).order('name'),
    supabase.rpc('is_company_admin', { cid: company.id }),
  ]);
  const withTool = (allDepts ?? []).filter((d) =>
    Array.isArray(d.tools) && (d.tools as string[]).includes(key));
  const mineIds = new Set(placement.departments.map((d) => d.id));
  const reachable = withTool.filter((d) => mineIds.has(d.id) || companyAdmin);
  const selected = reachable.find((d) => d.id === sp.d)
    ?? reachable.find((d) => d.id === placement.departments.find((p) => p.isPrimary)?.id)
    ?? reachable[0] ?? null;

  const banner = <>
    {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: '0 8px 14px' }}>Saved.</p>}
    {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px 14px' }}>{sp.msg || 'That did not work. Check your access.'}</p>}
  </>;

  if (!selected) return <>
    <PageHead title={tool.label} sub={tool.sub} />
    {banner}
    <div className="gl cd mut stg">
      {tool.label} belongs to {withTool.length ? withTool.map((d) => d.name).join(', ') : 'a department'}.
      You are not placed in a department that carries it, so it stays closed.
      Ask your department admin or a company admin if you need it.
      <div style={{ marginTop: 14 }}><Link href={`${base}/department`} className="pb" style={{ textDecoration: 'none' }}>Open my department</Link></div>
    </div>
  </>;

  const back = `${base}/tools/${key}?d=${selected.id}`;
  const switcher = reachable.length > 1 && (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 8px 16px' }}>
      <span className="mono mut" style={{ alignSelf: 'center' }}>Department</span>
      {reachable.map((d) => (
        <Link key={d.id} href={`${base}/tools/${key}?d=${d.id}`} className="chip"
          style={{ textDecoration: 'none', padding: '7px 13px', fontSize: 12, background: selected.id === d.id ? 'var(--ac)' : undefined, color: selected.id === d.id ? 'var(--acink)' : undefined }}>
          {d.name}</Link>))}
    </div>);

  const head = <>
    <PageHead title={tool.label} sub={`${selected.name} · ${tool.sub}`}
      right={<Link href={`${base}/department?d=${selected.id}`} className="pb" style={{ textDecoration: 'none' }}>Department home</Link>} />
    {banner}{switcher}
  </>;

  if (tool.utility) return <>{head}<DepartmentUtility utility={tool.utility} /></>;

  if (tool.special === 'repositories') {
    const { data: repos } = await supabase.from('github_repositories')
      .select('id, repo, branch, access_level, last_synced_at, last_commit_sha')
      .eq('company_id', company.id).order('repo');
    return <>{head}
      <div className="gl cd stg" style={{ display: 'grid', gap: 12 }}>
        {(repos ?? []).map((r) => (
          <div key={r.id} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid var(--gb)', paddingTop: 12, minWidth: 0 }}>
            <b style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>{r.repo}</b>
            <span className="chip">{r.branch}</span><span className="chip">{r.access_level}</span>
            <span className="mut" style={{ fontSize: 12 }}>
              {r.last_synced_at ? `Synced ${new Date(r.last_synced_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}` : 'Not synced yet'}
              {r.last_commit_sha ? ` · ${r.last_commit_sha.slice(0, 8)}` : ''}</span>
            <a className="pb" href={`https://github.com/${r.repo}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Open on GitHub</a>
          </div>))}
        {(repos ?? []).length === 0 && <p className="mut" style={{ margin: 0 }}>
          No repositories connected to {company.name} yet. HQ connects them in Settings; they will list here for this department.</p>}
      </div></>;
  }

  // Records tool.
  const [{ data: records }, { data: roster }, { data: junction }] = await Promise.all([
    supabase.from('department_records')
      .select('id, title, stage, fields, assignee_id, due_date, created_by, created_at')
      .eq('department_id', selected.id).eq('kind', tool.kind!)
      .order('created_at', { ascending: false }).limit(200),
    supabase.rpc('department_roster', { cid: company.id }),
    supabase.from('membership_departments').select('membership_id').eq('department_id', selected.id),
  ]);
  type Roster = { membership_id: string; user_id: string; name: string };
  const memberIds = new Set((junction ?? []).map((j) => j.membership_id as string));
  const members = ((roster ?? []) as Roster[]).filter((r) => memberIds.has(r.membership_id));
  const nameOf = (uid: string | null) => ((roster ?? []) as Roster[]).find((r) => r.user_id === uid)?.name ?? 'Colleague';
  const preset = tool.preset ?? {};
  const rows = (records ?? []).filter((r) =>
    Object.entries(preset).every(([k, v]) => (r.fields as Record<string, string>)?.[k] === v));
  const stages = tool.stages ?? ['New'];
  const closed = stages[stages.length - 1];
  const open = rows.filter((r) => r.stage !== closed).length;
  const canDelete = !!companyAdmin || !!placement.departments.find((d) => d.id === selected.id)?.isAdmin;

  return <>{head}
    <StatRow stats={[
      { label: 'Records', value: rows.length },
      { label: 'Open', value: open },
      { label: closed, value: rows.length - open },
      { label: 'Team members', value: members.length, note: selected.name },
    ]} />

    <form action={createDepartmentRecord.bind(null, back, key)} className="gl cd stg"
      style={{ display: 'grid', gap: 12, marginTop: 16 }}>
      <h3 style={{ fontSize: 20, margin: 0 }}>New {tool.label.toLowerCase().replace(/s$/, '')} record</h3>
      <input type="hidden" name="department_id" value={selected.id} />
      <input name="title" required maxLength={300} placeholder="Title" aria-label="Title" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(210px,100%),1fr))', gap: 12 }}>
        {(tool.fields ?? []).map((f) => (
          <label key={f.key} style={{ display: 'grid', gap: 6, minWidth: 0 }}>
            <span className="mono mut">{f.label}{f.required ? ' *' : ''}</span>
            {f.type === 'textarea'
              ? <textarea name={`f_${f.key}`} rows={3} required={f.required} placeholder={f.placeholder} />
              : f.type === 'select'
                ? <select name={`f_${f.key}`} required={f.required} style={{ width: '100%' }}>
                    <option value="">Choose…</option>
                    {(f.options ?? []).map((o) => <option key={o}>{o}</option>)}
                  </select>
                : <input name={`f_${f.key}`} type={f.type === 'url' ? 'url' : f.type} required={f.required} placeholder={f.placeholder} />}
          </label>))}
        <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
          <span className="mono mut">Assign to</span>
          <select name="assignee_id" style={{ width: '100%' }}>
            <option value="">Unassigned</option>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
          <span className="mono mut">Due date</span>
          <input name="due_date" type="date" />
        </label>
      </div>
      <button className="pb pri" style={{ justifySelf: 'start' }}>Add record</button>
    </form>

    <div style={{ display: 'grid', gap: 12, marginTop: 16 }} className="stg">
      {rows.map((r) => {
        const fields = (r.fields ?? {}) as Record<string, string>;
        return (
          <article key={r.id} className="gl cd" style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <b style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>{r.title}</b>
              <span className="chip">{r.stage}</span>
              {fields.severity && <span className="chip" style={{ color: ['High', 'Critical'].includes(fields.severity) ? 'var(--no)' : undefined }}>{fields.severity}</span>}
              {r.due_date && <span className="chip">Due {r.due_date}</span>}
            </div>
            <p className="mut" style={{ fontSize: 12, margin: '8px 0 0' }}>
              {nameOf(r.created_by)} · {new Date(r.created_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}
              {r.assignee_id ? ` · assigned to ${nameOf(r.assignee_id)}` : ''}</p>
            <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
              {(tool.fields ?? []).filter((f) => fields[f.key]).map((f) => (
                <p key={f.key} style={{ margin: 0, fontSize: 14, lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                  <span className="mut">{f.label}: </span>
                  {f.type === 'url'
                    ? <a href={fields[f.key]} target="_blank" rel="noreferrer">{fields[f.key]}</a>
                    : fields[f.key]}</p>))}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
              <form action={updateDepartmentRecord.bind(null, back, r.id)}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select name="stage" defaultValue={r.stage} aria-label="Stage">
                  {stages.map((st) => <option key={st}>{st}</option>)}
                </select>
                <select name="assignee_id" defaultValue={r.assignee_id ?? ''} aria-label="Assignee">
                  <option value="">Unassigned</option>
                  {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
                </select>
                <button className="pb">Update</button>
              </form>
              {canDelete && <ConfirmDelete action={deleteDepartmentRecord.bind(null, back, r.id)} what={`record “${r.title}”`} />}
              <span className="av" title={nameOf(r.assignee_id ?? r.created_by)}>{initials(nameOf(r.assignee_id ?? r.created_by))}</span>
            </div>
          </article>);
      })}
      {rows.length === 0 && <div className="gl cd mut">
        Nothing here yet. Add the first record above — it belongs to {selected.name} and only this department (plus company admins and HQ) can see it.</div>}
    </div>
  </>;
}
