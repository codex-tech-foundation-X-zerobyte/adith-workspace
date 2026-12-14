import { createClient } from '@/lib/supabase/server';
import { PageHead, StatRow, initials } from '@/components/ws/Bits';
import { when } from '@/lib/names';
import { setAutonomy, toggleTool, toggleConfirm, setRequirement, setInterview, purgeOld } from '@/app/ai-ops-actions';

const LEVELS = [['1', 'Read and answer'], ['2', 'Assist and prepare'], ['3', 'Execute authorized actions'], ['4', 'Controlled automation']];
const STATUS = ['submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'accepted', 'rejected', 'withdrawn'];
const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

// HQ only: what the AI may do, who may use each tool, which changes need a person, and a record of everything it did.
export default async function AiOperations({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams, supabase = await createClient();
  const [{ data: st }, { data: log }, { data: profs }] = await Promise.all([
    supabase.from('ai_settings').select('key, value'),
    supabase.from('ai_audit_log').select('id, actor_id, tool, result, approval, target_type, created_at').order('created_at', { ascending: false }).limit(40),
    supabase.from('profiles').select('id, full_name, email'),
  ]);
  const get = (k: string) => (st ?? []).find((r) => r.key === k)?.value;
  const level = String(get('autonomy_level') ?? '3'), tools = (get('tools') ?? {}) as Record<string, { enabled: boolean; kind: string; roles: string[] }>;
  const confirm = (get('confirm_required') ?? []) as string[], rec = (get('recruitment') ?? { required_fields: [], extra_required: {} }) as { required_fields: string[]; extra_required: Record<string, string[]>; pass_score?: number; interview_questions?: number; max_attempts?: number; retention_days?: number };
  const who = new Map((profs ?? []).map((p) => [p.id, p.full_name || p.email || 'Someone']));
  const rows = log ?? [], now = Date.now(), today = rows.filter((r) => now - new Date(r.created_at).getTime() < 864e5);
  if (!st || st.length === 0) return <><PageHead title="AI operations" sub="Only HQ can see and change these settings." /></>;
  const flash = sp.err ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.err}</p> : sp.ok ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.ok}</p> : null;
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="AI operations" sub="What the AI may do in the workspace. People connect their assistants under Account > AI connection; everything below applies to all of them." />
      {flash}
      <StatRow stats={[{ label: 'AI actions today', value: today.length }, { label: 'Refused today', value: today.filter((r) => r.result === 'denied').length, color: 'var(--warn)' }, { label: 'Waiting for a person', value: today.filter((r) => r.result === 'needs_confirmation').length }, { label: 'Autonomy level', value: Number(level) }]} />
      <div className="g2 stg" style={{ alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 16 }}>
          <form action={setAutonomy} className="gl cd" style={{ display: 'grid', gap: 12 }}><h3 style={{ fontSize: 19 }}>Autonomy</h3>
            <p className="mut" style={{ fontSize: 13, margin: 0 }}>Level 1 answers questions. Level 2 also prepares drafts. Level 3 can change records within each person&apos;s role. Level 4 is for multi-step work with less supervision. Confirmation rules below always apply.</p>
            <label className="mono mut" htmlFor="lvl">Level</label>
            <select id="lvl" name="level" defaultValue={level}>{LEVELS.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}</select>
            <button className="pb pri" type="submit">Save level</button></form>
          <form action={setInterview} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Careers interview</h3>
            <p className="mut" style={{ fontSize: 13, margin: 0 }}>Applicants are interviewed by the AI on the careers page. Their application is submitted only when their score reaches the pass mark. Changes apply to new interviews.</p>
            <label className="mono mut" htmlFor="ps">Pass mark (50 to 95)</label><input id="ps" name="pass_score" type="number" min={50} max={95} defaultValue={rec.pass_score ?? 70} required />
            <label className="mono mut" htmlFor="qn">Number of questions (4 to 10)</label><input id="qn" name="questions" type="number" min={4} max={10} defaultValue={rec.interview_questions ?? 6} required />
            <label className="mono mut" htmlFor="at">Attempts allowed before a block (1 to 5)</label><input id="at" name="attempts" type="number" min={1} max={5} defaultValue={rec.max_attempts ?? 3} required />
            <label className="mono mut" htmlFor="rt">Keep failed interviews for (days, 30 to 1825)</label><input id="rt" name="retention" type="number" min={30} max={1825} defaultValue={rec.retention_days ?? 365} required />
            <button className="pb pri" type="submit">Save interview settings</button></form>
          <form action={purgeOld} className="gl cd" style={{ display: 'grid', gap: 8 }}><h3 style={{ fontSize: 19 }}>Delete old interview records</h3>
            <p className="mut" style={{ fontSize: 13, margin: 0 }}>Deletes failed and abandoned interviews older than the retention period above. Passed interviews stay with their applications. People who are blocked stay blocked.</p>
            <button className="pb" type="submit">Delete old records now</button></form>
          <div className="gl cd"><h3 style={{ fontSize: 19 }}>Needs a person to confirm</h3>
            <p className="mut" style={{ fontSize: 13, margin: '6px 0 12px' }}>When the AI is asked to set one of these application statuses, it stops and asks the user first.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{STATUS.map((s) => <form key={s} action={toggleConfirm.bind(null, s)}><button type="submit" className="pb" aria-pressed={confirm.includes(s)} style={confirm.includes(s) ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : undefined}>{confirm.includes(s) ? '✓ ' : ''}{label(s)}</button></form>)}</div></div>
          <div className="gl cd"><h3 style={{ fontSize: 19 }}>Recruitment questions</h3>
            <p className="mut" style={{ fontSize: 13, margin: '6px 0 12px' }}>Always required: {rec.required_fields.map(label).join(', ') || 'nothing'}.</p>
            {Object.entries(rec.extra_required).map(([k, v]) => <p key={k} style={{ fontSize: 14, margin: '6px 0' }}>Roles containing <b style={{ fontWeight: 500 }}>{k}</b> also need {v.map(label).join(', ')}.</p>)}
            <form action={setRequirement} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              <label className="mono mut" htmlFor="rk">Role keyword (for example developer)</label><input id="rk" name="keyword" required maxLength={30} />
              <label className="mono mut" htmlFor="rf">Field</label><select id="rf" name="field">{['portfolio', 'github', 'linkedin', 'education', 'skills', 'experience', 'availability', 'age', 'state', 'city'].map((f) => <option key={f} value={f}>{label(f)}</option>)}</select>
              <label className="mono mut" htmlFor="rr">Then</label><select id="rr" name="required"><option value="yes">Require it</option><option value="no">Stop requiring it</option></select>
              <button className="pb pri" type="submit">Save</button></form></div>
        </div>
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="gl cd"><h3 style={{ fontSize: 19 }}>Tools</h3>
            <div style={{ display: 'grid', marginTop: 8 }}>{Object.entries(tools).map(([n, t]) => <form key={n} action={toggleTool.bind(null, n)} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 200px', fontSize: 14 }}>{label(n)}<span className="mut" style={{ display: 'block', fontSize: 12 }}>{t.kind === 'read' ? 'Reads' : t.kind === 'prepare' ? 'Prepares drafts' : 'Changes records'} · {t.roles.join(', ')}</span></span>
              <button className="pb" style={{ height: 34 }} type="submit" aria-pressed={t.enabled}>{t.enabled ? 'On · turn off' : 'Off · turn on'}</button></form>)}</div></div>
        </div>
      </div>
      <div className="gl cd stg"><h3 style={{ fontSize: 19 }}>AI activity</h3>
        <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Who used which tool and what happened. No applicant details are stored here.</p>
        <div style={{ display: 'grid', marginTop: 10 }}>{rows.map((r) => <div key={r.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '11px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
          <span className="av">{initials(who.get(r.actor_id ?? '') ?? '?')}</span><span style={{ flex: '1 1 200px', fontSize: 14 }}>{who.get(r.actor_id ?? '') ?? 'Someone'} <span className="mut">· {label(r.tool)}</span></span>
          <span className="mut" style={{ fontSize: 13 }}>{when(r.created_at)}</span>
          <span className="chip" style={{ color: r.result === 'ok' ? 'var(--ac)' : r.result === 'denied' ? 'var(--no)' : 'var(--warn)' }}>{r.result === 'ok' ? '✓ Done' : r.result === 'denied' ? 'Refused' : r.result === 'needs_confirmation' ? 'Waiting for a person' : 'Failed'}</span></div>)}
          {rows.length === 0 && <p className="mut" style={{ fontSize: 14, margin: '10px 0 0' }}>No AI activity yet.</p>}</div></div>
    </div>
  );
}
