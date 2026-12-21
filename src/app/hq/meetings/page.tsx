import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';
import CopyText from '@/components/CopyText';
import LocalTime from '@/components/LocalTime';
import { PageHead } from '@/components/ws/Bits';
import { scheduleHqMeeting, startHqMeeting } from './actions';
import DateTimeField from '@/components/DateTimeField';

// Every meeting across the group, each with its join link, and a way to start one now.
export default async function HqMeetings({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const sp = await searchParams, supabase = await createClient(), origin = await siteOrigin();
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const [{ data: cos }, { data: ms }] = await Promise.all([
    supabase.from('companies').select('id, name, slug').order('name'),
    supabase.from('meetings').select('id, company_id, scope, title, starts_at, duration_min, room_code, join_access, ended_at').is('ended_at', null).gte('starts_at', since).order('starts_at').limit(100),
  ]);
  const co = new Map((cos ?? []).map((c) => [c.id, c]));
  const statusOf = (m: { starts_at: string; duration_min: number }) => {
    const start = new Date(m.starts_at).getTime(), now = Date.now();
    if (start <= now && now < start + m.duration_min * 60000) return { key: 'live', label: 'Live now' };
    if (start - now <= 30 * 60000 && start > now) return { key: 'soon', label: 'Room open' };
    return { key: 'upcoming', label: 'Upcoming' };
  };
  return (
    <div className="mtg" style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Meetings" sub="Every meeting across the group, with its voice and video link. A general group meeting is hosted by the ADITH general group: everyone at ADITH can see it and join." />
      <form action={startHqMeeting} className="mtg-card stg" style={{ display: 'grid', gap: 16, padding: 24 }}>
        <div><h3 style={{ fontSize: 20, margin: 0 }}>Start a meeting</h3><p className="mut" style={{ fontSize: 13.5, margin: '6px 0 0' }}>Give it a clear title, pick who hosts it, then start. Choose the ADITH general group for a general group meeting that everyone at ADITH can join. The join link appears below.</p></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))', gap: 14 }}>
          <div><label className="mono mut" htmlFor="mt">Meeting title</label><input id="mt" name="title" className="in" maxLength={160} placeholder="e.g. ADITH weekly standup" style={{ marginTop: 8 }} /></div>
          <div><label className="mono mut" htmlFor="mc">Hosted by</label><select id="mc" name="company_id" required style={{ width: '100%', marginTop: 8 }}><option value="general">ADITH general group — general group meeting</option>{(cos ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', borderTop: '1px solid var(--mtg-bd)', paddingTop: 16 }}>
          <label style={{ display: 'flex', gap: 9, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}><input type="checkbox" name="open" value="yes" /> Anyone signed in with the link can join</label>
          <button className="pb pri" type="submit" style={{ height: 44, padding: '0 24px' }}>Start meeting now</button>
        </div>
      </form>
      <details className="npd">
        <summary className="pb">Schedule a meeting for later</summary>
        <form action={scheduleHqMeeting} className="npf" style={{ display: 'grid', gap: 14, marginTop: 14, maxWidth: 720 }}>
          <div><label className="mono mut" htmlFor="st">Meeting title</label><input id="st" name="title" className="in" required minLength={3} maxLength={160} placeholder="e.g. ADITH general meeting" style={{ marginTop: 8 }} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))', gap: 14 }}>
            <div><label className="mono mut" htmlFor="sc">Hosted by</label><select id="sc" name="company_id" required style={{ width: '100%', marginTop: 8 }}><option value="general">ADITH general group — general group meeting</option>{(cos ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <DateTimeField label="Starts" />
            <div><label className="mono mut" htmlFor="sd">Length in minutes</label><input id="sd" name="duration" type="number" min={5} max={720} defaultValue={60} className="in" style={{ marginTop: 8 }} /></div>
          </div>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <label style={{ display: 'flex', gap: 9, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}><input type="checkbox" name="open" value="yes" /> Anyone signed in with the link can join</label>
            <button className="pb pri" type="submit" style={{ height: 44, padding: '0 24px' }}>Schedule meeting</button>
          </div>
        </form>
      </details>
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Meeting scheduled. Everyone at ADITH has been notified.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work. Check your access and try again.</p>}
      <div className="mtg-sec" style={{ margin: '8px 0 0' }}><h3>Upcoming and in progress{(ms ?? []).length ? ` · ${(ms ?? []).length}` : ''}</h3></div>
      <div style={{ display: 'grid', gap: 12 }} className="stg">
        {(ms ?? []).map((m) => {
          const st = statusOf(m), d = new Date(m.starts_at);
          return (
          <div key={m.id} className="mtg-row">
            <div className="mtg-date" aria-hidden="true"><span>{d.toLocaleDateString('en', { month: 'short' })}</span><b>{d.getDate()}</b><span>{d.toLocaleDateString('en', { weekday: 'short' })}</span></div>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 17, fontWeight: 500, letterSpacing: '-.01em', overflowWrap: 'anywhere' }}>{m.title}</span>
                <span className={`mtg-chip ${st.key}`}><i />{st.label}</span>
                {m.scope === 'general' && <span className="mtg-chip">General group meeting</span>}
              </div>
              <div className="mtg-meta" style={{ marginTop: 7 }}>
                <span><b>{m.scope === 'general' ? 'ADITH general group' : co.get(m.company_id ?? '')?.name}</b></span>
                <span><LocalTime iso={m.starts_at} /></span>
                <span>{m.duration_min} min</span>
                <span>{m.join_access === 'signed_in' ? 'Open to anyone signed in' : m.join_access === 'link' ? 'Anyone with the link' : m.scope === 'general' ? 'Everyone at ADITH' : 'Company only'}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link className="pb pri" style={{ height: 38 }} href={`/meet/${m.room_code}`}>Join</Link>
              <CopyText text={`${origin}/meet/${m.room_code}`} label="Copy link" />
              {(m.scope === 'general' ? (cos ?? [])[0] : co.get(m.company_id ?? '')) && <Link className="pb" style={{ height: 38 }} href={`/c/${(m.scope === 'general' ? (cos ?? [])[0] : co.get(m.company_id ?? ''))!.slug}/meetings?m=${m.id}`}>Details</Link>}
            </div>
          </div>); })}
        {(ms ?? []).length === 0 && (
          <div className="mtg-empty"><b>No meetings scheduled</b>Start one above and its join link will appear here for the whole group.</div>)}
      </div>
    </div>
  );
}
