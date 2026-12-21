import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import { myPlacement } from '@/lib/myDepartments';
import { TOOLS, TOOL_BY_KEY, toolHref } from '@/lib/departmentTools';
import { SPECIALIST_TOOLS, SPECIALIST_BY_KEY } from '@/lib/departmentToolCatalog';
import { PageHead } from '@/components/ws/Bits';
import Avatar from '@/components/ws/Avatar';
import { avatarMap } from '@/lib/avatars';
import { placeInDepartment, removeFromDepartment, setDepartmentTools } from '@/app/department-actions';
import { departmentCheckIn, departmentCheckOut, departmentStartExtraHours, departmentStopExtraHours } from '@/app/department-tool-actions';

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
  const deniedTool = sp.denied ? (TOOL_BY_KEY.get(sp.denied) ?? SPECIALIST_BY_KEY.get(sp.denied)) : undefined;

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
  const todayLagos = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
  const [{ data: junction }, { data: roster }, { data: tasks }, { data: presence }, { data: founder }, { data: myReport }, { data: myExtraRows }] = await Promise.all([
    supabase.from('membership_departments').select('membership_id, department_id, is_admin, is_primary').eq('department_id', selected.id),
    supabase.rpc('department_roster', { cid: company.id }),
    supabase.from('tasks').select('id, title, status, priority, assignee_id, due_date').eq('company_id', company.id).eq('department_id', selected.id).order('due_date', { ascending: true, nullsFirst: false }).limit(50),
    supabase.rpc('department_presence', { cid: company.id }),
    supabase.rpc('is_founder', { uid: a.user.id }),
    supabase.from('daily_reports').select('checked_in_at, checked_out_at').eq('user_id', a.user.id).eq('company_id', company.id).eq('report_date', todayLagos).maybeSingle(),
    supabase.from('extra_hours_sessions').select('id, started_at, ended_at, focus').eq('user_id', a.user.id).eq('company_id', company.id).eq('report_date', todayLagos).order('started_at'),
  ]);
  type Roster = { membership_id: string; user_id: string; role: string; name: string; email: string | null; job_title: string | null };
  const avatars = await avatarMap(((roster ?? []) as Roster[]).map((r) => r.user_id));
  const staff = ((roster ?? []) as Roster[]).map((r) => ({ id: r.membership_id, user_id: r.user_id, role: r.role, name: r.name, job: r.job_title ?? '', avatarUrl: avatars.get(r.user_id) ?? null }));
  const nameOf = (uid: string | null) => staff.find((m) => m.user_id === uid)?.name ?? 'Colleague';
  const jByMem = new Map((junction ?? []).map((j) => [j.membership_id as string, j]));
  const members = staff.filter((m) => jByMem.has(m.id))
    .map((m) => ({ ...m, j: jByMem.get(m.id)! }))
    .sort((x, y) => Number(y.j.is_admin) - Number(x.j.is_admin) || x.name.localeCompare(y.name));
  const candidates = staff.filter((m) => !jByMem.has(m.id));
  const allTools = Array.isArray(selected.tools) ? selected.tools as string[] : [];
  const tools = allTools.filter((k) => TOOL_BY_KEY.has(k) && k !== 'department');
  const specialist = allTools.map((k) => SPECIALIST_BY_KEY.get(k)).filter((t): t is NonNullable<typeof t> => !!t);
  const back = `${base}/department?d=${selected.id}`;
  const openTasks = (tasks ?? []).filter((t) => t.status !== 'done');

  // Department office: check in here, stating how long you will stay.
  // The three founders are exempt; everyone else checks in by department.
  type Presence = { user_id: string; name: string; department_id: string | null; department_name: string | null;
    status: string; focus: string | null; checked_in_at: string | null;
    planned_from: string | null; planned_until: string | null; is_founder: boolean; extra_hours_started_at: string | null };
  const pres = ((presence ?? []) as Presence[]);
  const inDept = pres.filter((p) => p.department_id === selected.id && p.status !== 'offline');
  const myPres = pres.find((p) => p.user_id === a.user.id);
  const checkedInHere = !!myPres && myPres.department_id === selected.id && myPres.status !== 'offline';
  const lagosTime = (iso: string | null) => iso
    ? new Date(iso).toLocaleTimeString('en-NG', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' }) : '';
  const lagosInput = (d: Date) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).replace(', ', 'T').replace(' ', 'T');
  const nowInput = lagosInput(new Date());
  const laterInput = lagosInput(new Date(Date.now() + 4 * 3600_000));
  const isMemberHere = mine.has(selected.id);
  const officialDone = !!myReport?.checked_out_at;
  const myExtra = (myExtraRows ?? []).find((x) => !x.ended_at) ?? null;
  const extraDur = (from: string, to: string | null) => { const m = Math.max(0, Math.round(((to ? new Date(to).getTime() : Date.now()) - new Date(from).getTime()) / 60000)); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
  const extraForm = (isMemberHere || founder) && (
    <form action={departmentStartExtraHours.bind(null, back)} style={{ display: 'grid', gap: 12, marginTop: 14 }}>
      <input type="hidden" name="department_id" value={selected.id} />
      <input name="focus" maxLength={300} placeholder="What are you working on in extra hours?" aria-label="Extra hours focus" />
      <button className="pb pri" type="submit" style={{ justifySelf: 'start' }}>Start extra hours</button>
    </form>
  );
  const extraRunning = myExtra && (
    <div style={{ marginTop: 12 }}>
      <p style={{ fontSize: 14, lineHeight: 1.6, margin: 0 }}>
        <b>Extra hours running</b> since {lagosTime(myExtra.started_at)} · {extraDur(myExtra.started_at, null)} so far.
        <span className="mut"> This is not an official check-in and is not paid hourly; it is tracked separately for a possible bonus or award. Your official session and daily report stay untouched.</span>
      </p>
      <form action={departmentStopExtraHours.bind(null, back)} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
        <input name="note" maxLength={8000} placeholder="Note on this extra work (optional)" aria-label="Extra hours note" />
        <button className="pb pri" type="submit" style={{ justifySelf: 'start' }}>Stop extra hours</button>
      </form>
    </div>
  );

  return (<>
    <PageHead title={selected.name} sub={selected.tagline || selected.description || `Your department in ${company.name}.`}
      right={mine.get(selected.id)?.isAdmin ? <span className="chip" style={{ padding: '7px 13px', fontSize: 12 }}>Department admin</span> : undefined} />
    {banner}{switcher}

    <section className="gl cd stg" style={{ marginBottom: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ fontSize: 20, margin: 0, flex: '1 1 200px' }}>{selected.name} office</h3>
        <span className="chip">{inDept.length} checked in</span>
        {founder && <span className="chip">Founder — no check-in needed</span>}
      </div>
      {myExtra
        ? extraRunning
        : founder
        ? <><p className="mut" style={{ fontSize: 14, lineHeight: 1.6 }}>
            Founders do not check in by department. Presence below is this department;
            the <Link href={`${base}/office`}>office floor</Link> shows every department.
            {officialDone ? ' Your official session for today is done; working again is extra hours.' : ' Working beyond the day is extra hours, tracked separately and not paid hourly.'}</p>
            {extraForm}</>
        : officialDone
          ? <><p style={{ fontSize: 14, lineHeight: 1.6, margin: '12px 0 0' }}>
              Official session done for today{myReport?.checked_in_at ? <> · <b>{lagosTime(myReport.checked_in_at)}</b> to <b>{lagosTime(myReport.checked_out_at)}</b></> : ''}.
              <span className="mut"> Official check-in is once per day and pay comes from that session. Working again now is <b>Extra hours</b> — not paid hourly, tracked separately for a possible bonus or award.</span></p>
              {(myExtraRows ?? []).filter((x) => x.ended_at).map((x) => (
                <p key={x.id} className="mut" style={{ fontSize: 13, margin: '8px 0 0' }}>Extra hours today: {lagosTime(x.started_at)} – {lagosTime(x.ended_at)} · {extraDur(x.started_at, x.ended_at)}</p>))}
              {isMemberHere ? extraForm : <p className="mut" style={{ fontSize: 14 }}>Members start extra hours here.</p>}</>
        : checkedInHere
          ? <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
              <span style={{ fontSize: 14 }}>
                You are checked in{myPres?.planned_from && myPres?.planned_until
                  ? <> from <b>{lagosTime(myPres.planned_from)}</b> to <b>{lagosTime(myPres.planned_until)}</b></> : ''}
                {myPres?.focus ? <span className="mut"> · {myPres.focus}</span> : ''}</span>
              <form action={departmentCheckOut.bind(null, back)}>
                <button className="pb" type="submit">Check out</button></form>
              <Link href={`${base}/office`} className="pb" style={{ textDecoration: 'none' }}>Daily report</Link>
            </div>
          : isMemberHere
            ? <form action={departmentCheckIn.bind(null, back)} style={{ display: 'grid', gap: 12, marginTop: 14 }}>
                <input type="hidden" name="department_id" value={selected.id} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 12 }}>
                  <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                    <span className="mono mut">From</span>
                    <input name="planned_from" type="datetime-local" required defaultValue={nowInput} /></label>
                  <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                    <span className="mono mut">To — how long will you stay?</span>
                    <input name="planned_until" type="datetime-local" required defaultValue={laterInput} /></label>
                  <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                    <span className="mono mut">Status</span>
                    <select name="status" style={{ width: '100%' }}>
                      <option value="online">Online</option><option value="busy">Busy</option><option value="break">On break</option>
                    </select></label>
                </div>
                <input name="focus" maxLength={300} placeholder="What are you working on in this department today?" aria-label="Focus" />
                <button className="pb pri" type="submit" style={{ justifySelf: 'start' }}>Check in to {selected.name}</button>
              </form>
            : <p className="mut" style={{ fontSize: 14 }}>You are viewing this department as a company admin. Members check in here.</p>}
      <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
        {inDept.map((p) => (
          <div key={p.user_id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
            <Avatar name={p.name} url={avatars.get(p.user_id)} size={34} presence={p.status} />
            <span style={{ flex: '1 1 160px', minWidth: 0 }}>{p.name}
              {p.focus && <span className="mut" style={{ fontSize: 12 }}> · {p.focus}</span>}</span>
            <span className="chip" style={{ color: p.extra_hours_started_at ? 'var(--warn)' : p.status === 'online' ? '#22C55E' : '#EAB308' }}>{p.extra_hours_started_at ? 'Extra hours' : p.status}</span>
            {p.extra_hours_started_at
              ? <span className="mut" style={{ fontSize: 12 }}>extra since {lagosTime(p.extra_hours_started_at)} · not paid hourly</span>
              : p.planned_until && <span className="mut" style={{ fontSize: 12 }}>
              {lagosTime(p.planned_from)} – {lagosTime(p.planned_until)}</span>}
          </div>))}
        {inDept.length === 0 && <p className="mut" style={{ margin: 0, fontSize: 14 }}>Nobody is checked in to this department yet.</p>}
      </div>
    </section>

    {specialist.length > 0 && <>
      <div className="mono mut" style={{ margin: '4px 8px 12px' }}>{selected.name} tools</div>
      <div className="stg" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 16, marginBottom: 20 }}>
        {specialist.map((t) => (
          <Link key={t.key} href={`${base}/tools/${t.key}?d=${selected.id}`} className="gl cd" style={{ textDecoration: 'none', color: 'inherit', minWidth: 0 }}>
            <div style={{ fontSize: 17 }}>{t.label}</div>
            <p className="mut" style={{ fontSize: 13, lineHeight: 1.55, margin: '8px 0 0' }}>{t.sub}</p>
            <div className="mono mut" style={{ fontSize: 11, marginTop: 10 }}>{t.group}</div>
          </Link>))}
      </div>
    </>}

    <div className="mono mut" style={{ margin: '4px 8px 12px' }}>Workspace</div>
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
              <Avatar name={m.name} url={m.avatarUrl} size={34} />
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
          <div className="mono mut" style={{ marginBottom: 8 }}>Specialist tools</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 10 }}>
            {SPECIALIST_TOOLS.map((t) => (
              <label key={t.key} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                <input type="checkbox" name="tools" value={t.key} defaultChecked={allTools.includes(t.key)} style={{ width: 18, height: 18 }} /> {t.label}
              </label>))}
          </div>
          <div className="mono mut" style={{ margin: '16px 0 8px' }}>Workspace modules</div>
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
