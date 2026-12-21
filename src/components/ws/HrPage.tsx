import { PageHead, StatRow, initials } from './Bits';
import { RichText } from '@/components/Markdown';
import { loadHr, STAGES, STAGE_LABEL, LEAVE_TYPES, type Leave } from '@/lib/hrData';
import { requestLeave, cancelLeave, decideLeave, startOnboarding, setTask, setStage, addHrOfficer, removeHrOfficer, liftBlock } from '@/app/hr-actions';

const fmt = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const range = (l: Leave) => (l.startsOn === l.endsOn ? fmt(l.startsOn) : `${fmt(l.startsOn)} to ${fmt(l.endsOn)}`);
const days = (l: Leave) => Math.round((new Date(l.endsOn).getTime() - new Date(l.startsOn).getTime()) / 86400000) + 1;
const Field = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) => <><label className="mono mut" htmlFor={id}>{label}</label>{children}</>;

// Human resources (design view 18): four stat cards, headcount, recruitment funnel, onboarding and leave requests.
// Restricted to HR officers; everyone else sees only their own leave and the form to ask for it.
export default async function HrPage({ base, companyId, sp }: { base: string; companyId?: string; sp: { ok?: string; err?: string } }) {
  const d = await loadHr(companyId), today = new Date().toISOString().slice(0, 10);
  const flash = sp.err ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.err}</p> : sp.ok ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.ok}</p> : null;
  const fixed = companyId ?? (d.mine.length === 1 ? d.mine[0].id : null);
  const pending = d.leave.filter((l) => l.status === 'pending' && d.officer[l.companyId] && !l.mine);
  const recent = d.leave.filter((l) => d.officer[l.companyId] && !l.mine && l.status !== 'pending').slice(0, 8);
  const own = d.leave.filter((l) => l.mine && l.status !== 'cancelled' && l.endsOn >= today.slice(0, 10) || (l.mine && l.status === 'pending'));
  const funnelMax = Math.max(d.funnel[0]?.value ?? 0, 1);

  const leaveForm = d.mine.length > 0 && (
    <details className="npd"><summary className="pb pri">Request leave</summary>
      <form action={requestLeave.bind(null, base, fixed)} className="npf" style={{ display: 'grid', gap: 10 }}>
        {!fixed && <><Field id="lc" label="Company"><select id="lc" name="company_id" required>{d.mine.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></>}
        <Field id="lt" label="Type"><select id="lt" name="leave_type" defaultValue="annual">{Object.entries(LEAVE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field id="ls" label="From"><input id="ls" name="starts_on" type="date" required min={today} /></Field>
        <Field id="le" label="To"><input id="le" name="ends_on" type="date" required min={today} /></Field>
        <Field id="ln" label="Note for HR (optional, please do not include medical details)"><textarea id="ln" name="note" rows={2} maxLength={300} /></Field>
        <button className="pb pri" type="submit">Send to HR</button>
      </form></details>);

  if (!d.isOfficer) return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Human resources" sub="People operations are handled by HR officers. Here you can ask for leave and see your own requests." right={leaveForm || undefined} />
      {flash}
      <div className="gl cd stg"><h3 style={{ fontSize: 19 }}>My leave</h3>
        {own.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '12px 0 0' }}>You have no leave requests coming up.</p>}
        <div style={{ display: 'grid', marginTop: 12 }}>{own.map((l) => <MyLeave key={l.id} l={l} base={base} />)}</div></div>
    </div>);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Human resources" sub="People operations. Restricted to HR officers of each company." right={leaveForm || undefined} />
      {flash}
      <StatRow stats={[{ label: 'Headcount', value: d.stats.headcount }, { label: 'New hires (30 days)', value: d.stats.newHires, color: 'var(--ac)' }, { label: 'On leave today', value: d.stats.onLeave }, { label: 'Open roles', value: d.stats.openRoles, color: 'var(--warn)' }]} />
      <div className="g3 stg" style={{ alignItems: 'start' }}>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Headcount</h3>
          <div style={{ display: 'grid', gap: 20, marginTop: 22 }}>
            {d.bars.map((b) => <div key={b.id}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}><span>{b.name}</span><span className="mut">{b.value}</span></div>
              <div className="trk"><div className="bar" style={{ width: `${Math.max(2, Math.round((b.value / Math.max(...d.bars.map((x) => x.value), 1)) * 100))}%`, background: b.accent }} /></div></div>)}
            {d.bars.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No staff yet.</p>}</div></div>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Recruitment funnel</h3>
          <div style={{ display: 'grid', gap: 10, marginTop: 22 }}>
            {d.funnel.map((f) => <div key={f.stage} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: Math.max(160, Math.round((f.value / funnelMax) * 220)), height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', padding: '0 12px', fontSize: 13, color: 'var(--acink)', whiteSpace: 'nowrap', background: 'var(--ac)', opacity: 0.4 + (f.value / funnelMax) * 0.6 }}>{f.label}</div>
              <span className="mut" style={{ fontSize: 13 }}>{f.value}</span></div>)}</div>
          {d.applications.length === 0 && <p className="mut" style={{ fontSize: 13, margin: '14px 0 0' }}>No applications yet. They arrive from the public Careers page.</p>}</div>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Onboarding</h3>
          <div style={{ display: 'grid', gap: 18, marginTop: 20 }}>
            {d.onboarding.filter((o) => o.pct < 100).slice(0, 6).map((o) => <div key={o.id}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 8 }}><span>{o.name}</span><span className="mut">{o.pct}%</span></div><div className="pg"><i style={{ width: `${o.pct}%` }} /></div></div>)}
            {d.onboarding.filter((o) => o.pct < 100).length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No one is being onboarded right now.</p>}</div></div>
      </div>

      <div className="gl cd stg"><h3 style={{ fontSize: 19 }}>Leave requests</h3>
        <div style={{ display: 'grid', marginTop: 12 }}>
          {pending.map((l) => <div key={l.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
            <span className="av">{initials(l.who)}</span>
            <span style={{ flex: '1 1 180px', fontSize: 15 }}>{l.who} <span className="mut">· {LEAVE_TYPES[l.type]} · {l.company}</span>{l.note && <span className="mut" style={{ display: 'block', fontSize: 13 }}><RichText text={l.note} /></span>}</span>
            <span className="mut" style={{ fontSize: 14 }}>{range(l)} · {days(l)} {days(l) === 1 ? 'day' : 'days'}</span>
            <form action={decideLeave.bind(null, base, l.id, 'approved')}><button className="pb pri" style={{ height: 34 }} type="submit">Approve</button></form>
            <details><summary className="pb" style={{ height: 34 }}>Refuse</summary>
              <form action={decideLeave.bind(null, base, l.id, 'rejected')} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                <label className="mono mut" htmlFor={`rn${l.id}`}>Reason (the person will see it)</label><input id={`rn${l.id}`} name="note" required minLength={5} maxLength={500} />
                <button className="pb" type="submit">Refuse leave</button></form></details>
          </div>)}
          {pending.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '8px 0 0', borderTop: '1px solid var(--gb)', paddingTop: 14 }}>No leave requests are waiting.</p>}
          {recent.map((l) => <div key={l.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
            <span className="av">{initials(l.who)}</span><span style={{ flex: '1 1 180px', fontSize: 15 }}>{l.who} <span className="mut">· {LEAVE_TYPES[l.type]}</span></span>
            <span className="mut" style={{ fontSize: 14 }}>{range(l)}</span>
            <span className="chip" style={{ color: l.status === 'approved' ? 'var(--ac)' : 'var(--no)' }}>{l.status === 'approved' ? '✓ Approved' : 'Refused'}</span></div>)}
        </div>
        {own.length > 0 && <><h3 style={{ fontSize: 17, marginTop: 22 }}>My leave</h3><div style={{ display: 'grid', marginTop: 6 }}>{own.map((l) => <MyLeave key={l.id} l={l} base={base} />)}</div></>}
      </div>

      <div className="gl cd stg"><h3 style={{ fontSize: 19 }}>AI interviews</h3>
        <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Every attempt, including the ones that did not pass. Open one to read the questions and the answers.</p>
        <div style={{ display: 'grid', marginTop: 10 }}>
          {d.interviews.map((v) => <details key={v.id} style={{ borderTop: '1px solid var(--gb)', padding: '12px 0' }}>
            <summary style={{ cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', listStyle: 'none' }}>
              <span style={{ flex: '1 1 220px', fontSize: 15 }}>{v.name} <span className="mut">· {v.role} · attempt {v.attempt}</span></span>
              <span className="mut" style={{ fontSize: 13 }}>{fmt(v.at.slice(0, 10))}</span>
              <span className="chip" style={{ color: v.status === 'submitted' ? 'var(--ac)' : v.status === 'not_passed' ? 'var(--no)' : 'var(--warn)' }}>{v.status === 'submitted' ? `Passed ${v.score}` : v.status === 'not_passed' ? `Not passed ${v.score}` : 'In progress'}</span>
              {v.flag && <span className="chip" style={{ color: 'var(--warn)' }}>Check: look-alike of a blocked applicant</span>}
            </summary>
            {v.breakdown && <p className="mut" style={{ fontSize: 13, margin: '10px 0 0' }}>{Object.entries(v.breakdown).map(([k, n]) => `${k.replace('_', ' ')} ${n}`).join(' · ')}</p>}
            {v.summary && <div style={{ fontSize: 14, margin: '8px 0 0' }}><RichText text={v.summary} /></div>}
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>{v.transcript.map((t, i) => <div key={i} style={{ fontSize: 14, lineHeight: 1.5, padding: '8px 12px', borderRadius: 12, background: t.role === 'user' ? 'var(--gh)' : 'transparent', border: '1px solid var(--gb)', overflowWrap: 'anywhere' }}><span className="mono mut" style={{ fontSize: 11 }}>{t.role === 'user' ? 'APPLICANT' : 'AI INTERVIEWER'}</span><RichText text={t.text} /></div>)}</div>
          </details>)}
          {d.interviews.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '10px 0 0' }}>No interviews yet.</p>}</div>
        {d.blocks.length > 0 && <><h3 style={{ fontSize: 17, marginTop: 24 }}>Blocked applicants</h3>
          <p className="mut" style={{ fontSize: 13, margin: '4px 0 0' }}>Blocked after using every attempt. Their device, email and phone are blocked together. Lifting a block gives them their attempts again.</p>
          {d.blocks.map((b) => <form key={b.group} action={liftBlock.bind(null, base, b.group)} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap', marginTop: 4 }}>
            <span style={{ flex: '1 1 200px', fontSize: 14 }}>{b.person}<span className="mut" style={{ display: 'block', fontSize: 12 }}>blocked {fmt(b.at.slice(0, 10))} · {b.kinds.join(', ')}</span></span><button className="pb" style={{ height: 34 }} type="submit">Lift block</button></form>)}</>}
      </div>

      <div className="g2 stg" style={{ alignItems: 'start' }}>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Applications</h3>
          <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Move people along as the hiring team works through them. The funnel above counts everyone who reached a stage or went past it.</p>
          <div style={{ display: 'grid', marginTop: 10 }}>
            {d.applications.slice(0, 25).map((x) => <form key={x.id} action={setStage.bind(null, base, x.id)} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 160px', fontSize: 15 }}>{x.name}<span className="mut" style={{ display: 'block', fontSize: 12 }}>{x.reference} · {x.job} · {x.company}{x.score !== null ? ` · interview ${x.score}/100` : ''}</span></span>
              <label className="mono mut" htmlFor={`st${x.id}`} style={{ position: 'absolute', left: -9999 }}>Stage for {x.name}</label>
              <select id={`st${x.id}`} name="stage" defaultValue={x.stage} style={{ maxWidth: 240 }}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>
              <button className="pb" style={{ height: 34 }} type="submit">Save</button></form>)}
            {d.applications.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '10px 0 0' }}>Nothing to review yet.</p>}</div></div>
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="gl cd"><h3 style={{ fontSize: 19 }}>Onboarding checklists</h3>
            {d.onboarding.map((o) => <details key={o.id} style={{ borderTop: '1px solid var(--gb)', padding: '10px 0', marginTop: 8 }}>
              <summary style={{ cursor: 'pointer', fontSize: 15 }}>{o.name} <span className="mut" style={{ fontSize: 13 }}>· {o.role || o.company} · {o.pct}%</span></summary>
              <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>{o.tasks.map((t) => <form key={t.id} action={setTask.bind(null, base, t.id, !t.done)}>
                <button type="submit" className="mut" style={{ all: 'unset', cursor: 'pointer', fontSize: 14, display: 'flex', gap: 10, alignItems: 'center', color: t.done ? 'var(--ac)' : 'var(--ink)' }} aria-label={`${t.done ? 'Mark not done' : 'Mark done'}: ${t.title}`}>
                  <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 6, border: '1.5px solid currentColor', display: 'grid', placeItems: 'center', fontSize: 12 }}>{t.done ? '✓' : ''}</span>{t.title}</button></form>)}</div></details>)}
            {d.onboarding.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '10px 0 0' }}>Start onboarding when someone joins.</p>}</div>
          <form action={startOnboarding.bind(null, base, companyId ?? null)} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Start onboarding</h3>
            {!companyId && <Field id="oc" label="Company"><select id="oc" name="company_id" required>{d.companies.filter((c) => d.officer[c.id]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
            <Field id="on" label="Name"><input id="on" name="person_name" required minLength={2} maxLength={120} /></Field>
            <Field id="or" label="Role (optional)"><input id="or" name="role_title" maxLength={120} /></Field>
            <Field id="os" label="Start date (optional)"><input id="os" name="starts_on" type="date" /></Field>
            <button className="pb pri" type="submit">Start with the standard checklist</button></form>
          {d.isHq && <div className="gl cd"><h3 style={{ fontSize: 19 }}>HR officers</h3>
            <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Officers decide leave, move applications and run onboarding. HQ can always do all of it.</p>
            {d.officers.map((m) => <form key={m.id} action={removeHrOfficer.bind(null, base, m.id)} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderTop: '1px solid var(--gb)', fontSize: 14, marginTop: 4 }}><span>{m.name}<span className="mut" style={{ fontSize: 12 }}> · {m.company}</span></span><button className="mut" style={{ all: 'unset', cursor: 'pointer', fontSize: 13 }} type="submit">Remove</button></form>)}
            {d.officers.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '10px 0 0' }}>No HR officers yet. Only HQ can do HR work until you add people.</p>}
            <form action={addHrOfficer.bind(null, base)} style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <Field id="he" label="Their email (they need an account)"><input id="he" name="email" type="email" required /></Field>
              <Field id="hc" label="For"><select id="hc" name="company_id"><option value="">The whole group</option>{d.companies.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}</select></Field>
              <button className="pb pri" type="submit">Add HR officer</button></form></div>}
        </div>
      </div>
    </div>
  );
}

function MyLeave({ l, base }: { l: Leave; base: string }) {
  return (
    <div style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
      <span style={{ flex: '1 1 180px', fontSize: 15 }}>{LEAVE_TYPES[l.type]}<span className="mut" style={{ display: 'block', fontSize: 13 }}>{range(l)} · {l.company}{l.status === 'rejected' && l.decisionNote ? ` · ${l.decisionNote}` : ''}</span></span>
      <span className="chip" style={{ color: l.status === 'approved' ? 'var(--ac)' : l.status === 'rejected' ? 'var(--no)' : undefined }}>{l.status === 'pending' ? 'Waiting for HR' : l.status === 'approved' ? '✓ Approved' : 'Refused'}</span>
      {(l.status === 'pending' || l.status === 'approved') && <form action={cancelLeave.bind(null, base, l.id)}><button className="pb" style={{ height: 34 }} type="submit">Cancel</button></form>}
    </div>);
}
