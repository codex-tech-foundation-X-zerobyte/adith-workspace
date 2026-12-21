import { createClient } from '@/lib/supabase/server';
import { PageHead, StatRow, initials } from '@/components/ws/Bits';
import { when } from '@/lib/names';
import { setAutonomy, toggleTool, toggleConfirm, setRequirement, setInterview, purgeOld, setStyle, toggleConfirmTool, setLimit, toggleAlert, markAlertsRead } from '@/app/ai-ops-actions';

const LEVELS = [['1', 'Read and answer'], ['2', 'Assist and prepare'], ['3', 'Execute authorized actions'], ['4', 'Controlled automation']];
const STATUS = ['submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'accepted', 'rejected', 'withdrawn'];
const CONFIRMABLE: [string, string][] = [['add_task', 'Add a task'], ['set_task_status', 'Change a task status'], ['submit_task', 'Submit a task'], ['submit_application', 'Submit an application'], ['update_application_status', 'Change an application status'], ['update_recruitment_config', 'Change recruitment rules'], ['create_invite', 'Invite a person'], ['add_decision', 'Record a decision'], ['check_in', 'Check in'], ['check_out', 'Check out'], ['mark_notification_read', 'Mark notifications read'], ['record_interview_review', 'Score an interview'], ['delete_project', 'Delete a project']];
const ALERTS: [string, string, string][] = [['refused', 'Refused actions', 'The AI tried something that is switched off, outside the person\'s role or blocked by the autonomy level.'], ['limit_hit', 'Hourly limit reached', 'Someone\'s AI hit the cap on changes per hour.'], ['errors', 'Failed actions', 'A tool call failed. Can be noisy, so it starts switched off.']];
const KIND: Record<string, string> = { refused: 'Refused', limit_hit: 'Hourly limit', error: 'Failed' };
const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

// HQ only: what the AI may do, who may use each tool, which changes need a person, and a record of everything it did.
export default async function AiOperations({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams, supabase = await createClient();
  const [{ data: st }, { data: log }, { data: profs }, { data: alerts }] = await Promise.all([
    supabase.from('ai_settings').select('key, value'),
    supabase.from('ai_audit_log').select('id, actor_id, tool, result, approval, target_type, created_at').order('created_at', { ascending: false }).limit(40),
    supabase.from('profiles').select('id, full_name, email'),
    supabase.from('ai_alerts').select('id, kind, actor_id, tool, detail, count, last_at, read_at').order('last_at', { ascending: false }).limit(30),
  ]);
  const get = (k: string) => (st ?? []).find((r) => r.key === k)?.value;
  const level = String(get('autonomy_level') ?? '3'), tools = (get('tools') ?? {}) as Record<string, { enabled: boolean; kind: string; roles: string[] }>;
  const confirm = (get('confirm_required') ?? []) as string[], rec = (get('recruitment') ?? { required_fields: [], extra_required: {} }) as { required_fields: string[]; extra_required: Record<string, string[]>; pass_score?: number; interview_questions?: number; max_attempts?: number; retention_days?: number };
  const style = (get('style') ?? { tone: 'professional', length: 'normal', note: '' }) as { tone: string; length: string; note: string };
  const esc = (get('escalation') ?? { confirm_tools: [], max_changes_per_hour: 60 }) as { confirm_tools: string[]; max_changes_per_hour: number };
  const al = (get('alerts') ?? { refused: true, limit_hit: true, errors: false }) as Record<string, boolean>;
  const unread = (alerts ?? []).filter((a) => !a.read_at).length;
  const who = new Map((profs ?? []).map((p) => [p.id, p.full_name || p.email || 'Someone']));
  const rows = log ?? [], now = Date.now(), today = rows.filter((r) => now - new Date(r.created_at).getTime() < 864e5);
  if (!st || st.length === 0) return <><PageHead title="AI operations" sub="Only HQ can see and change these settings." /></>;
  const flash = sp.err ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.err}</p> : sp.ok ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.ok}</p> : null;
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="AI operations" sub="What the AI may do in the workspace. People connect their assistants under Account > AI connection; everything below applies to all of them." />
      {flash}
      <StatRow stats={[{ label: 'AI actions today', value: today.length }, { label: 'Refused today', value: today.filter((r) => r.result === 'denied').length, color: 'var(--warn)' }, { label: 'Waiting for a person', value: today.filter((r) => r.result === 'needs_confirmation').length }, { label: 'Unread alerts', value: unread, color: unread ? 'var(--warn)' : undefined }, { label: 'Autonomy level', value: Number(level) }]} />
      <div className="g2 stg" style={{ alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 16 }}>
          <form action={setAutonomy} className="gl cd" style={{ display: 'grid', gap: 12 }}><h3 style={{ fontSize: 19 }}>Autonomy</h3>
            <p className="mut" style={{ fontSize: 13, margin: 0 }}>Level 1 answers questions. Level 2 also prepares drafts. Level 3 can change records within each person&apos;s role. Level 4 is for multi-step work with less supervision. Confirmation rules below always apply.</p>
            <label className="mono mut" htmlFor="lvl">Level</label>
            <select id="lvl" name="level" defaultValue={level}>{LEVELS.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}</select>
            <button className="pb pri" type="submit">Save level</button></form>
          <form action={setStyle} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Response style</h3>
            <p className="mut" style={{ fontSize: 13, margin: 0 }}>How connected assistants talk to your people, and how the careers interviewer words its questions. Scoring of interviews is never affected.</p>
            <label className="mono mut" htmlFor="tone">Tone</label>
            <select id="tone" name="tone" defaultValue={style.tone}><option value="professional">Professional and courteous</option><option value="friendly">Warm and friendly</option><option value="direct">Direct and to the point</option></select>
            <label className="mono mut" htmlFor="len">Answer length (connected assistants)</label>
            <select id="len" name="length" defaultValue={style.length}><option value="brief">Brief</option><option value="normal">Normal</option><option value="detailed">Detailed</option></select>
            <label className="mono mut" htmlFor="note">Extra instruction (optional, up to 300 characters)</label>
            <textarea id="note" name="note" rows={3} maxLength={300} defaultValue={style.note} placeholder="For example: always address people by their first name." />
            <button className="pb pri" type="submit">Save style</button></form>
          <div className="gl cd"><h3 style={{ fontSize: 19 }}>Escalation rules</h3>
            <p className="mut" style={{ fontSize: 13, margin: '6px 0 12px' }}>Actions the AI may only take after a person confirms them. The AI stops, asks the user, and repeats the action with their confirmation.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{CONFIRMABLE.map(([k, l]) => <form key={k} action={toggleConfirmTool.bind(null, k)}><button type="submit" className="pb" aria-pressed={esc.confirm_tools.includes(k)} style={esc.confirm_tools.includes(k) ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : undefined}>{esc.confirm_tools.includes(k) ? '✓ ' : ''}{l}</button></form>)}</div>
            <form action={setLimit} style={{ display: 'grid', gap: 8, marginTop: 16 }}>
              <label className="mono mut" htmlFor="lim">Most changes one person&apos;s AI may make per hour (5 to 500)</label>
              <input id="lim" name="limit" type="number" min={5} max={500} defaultValue={esc.max_changes_per_hour} required />
              <p className="mut" style={{ fontSize: 12, margin: 0 }}>Reading and answering are never limited. Past the limit the AI is refused until the hour has passed.</p>
              <button className="pb pri" type="submit">Save limit</button></form></div>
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
          <div className="gl cd"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}><h3 style={{ fontSize: 19 }}>Alerts</h3>{unread > 0 && <form action={markAlertsRead}><button className="pb" style={{ height: 34 }} type="submit">Mark all read</button></form>}</div>
            <p className="mut" style={{ fontSize: 13, margin: '6px 0 12px' }}>HQ is told here, and by the badge on AI operations in the sidebar. Choose what counts.</p>
            <div style={{ display: 'grid', gap: 4 }}>{ALERTS.map(([k, l, d]) => <form key={k} action={toggleAlert.bind(null, k)} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 200px', fontSize: 14 }}>{l}<span className="mut" style={{ display: 'block', fontSize: 12 }}>{d}</span></span>
              <button className="pb" style={{ height: 34 }} type="submit" aria-pressed={!!al[k]}>{al[k] ? 'On · turn off' : 'Off · turn on'}</button></form>)}</div>
            <div style={{ display: 'grid', marginTop: 8 }}>{(alerts ?? []).map((a) => <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap', opacity: a.read_at ? 0.6 : 1 }}>
              <span className="chip" style={{ color: a.kind === 'error' ? 'var(--warn)' : 'var(--no)' }}>{KIND[a.kind]}</span>
              <span style={{ flex: '1 1 180px', fontSize: 14 }}>{who.get(a.actor_id ?? '') ?? 'Someone'} · {label(a.tool)}{a.count > 1 ? ` · ${a.count} times` : ''}<span className="mut" style={{ display: 'block', fontSize: 12 }}>{a.detail}</span></span>
              <span className="mut" style={{ fontSize: 12 }}>{when(a.last_at)}</span></div>)}
              {(alerts ?? []).length === 0 && <p className="mut" style={{ fontSize: 14, margin: '8px 0 0' }}>No alerts yet.</p>}</div></div>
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
