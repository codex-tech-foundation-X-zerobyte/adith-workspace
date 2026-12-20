import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';
import CopyText from '@/components/CopyText';
import LocalTime from '@/components/LocalTime';
import { PageHead } from '@/components/ws/Bits';
import { startHqMeeting } from './actions';

// Every meeting across the group, each with its join link, and a way to start one now.
export default async function HqMeetings({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams, supabase = await createClient(), origin = await siteOrigin();
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const [{ data: cos }, { data: ms }] = await Promise.all([
    supabase.from('companies').select('id, name, slug').order('name'),
    supabase.from('meetings').select('id, company_id, title, starts_at, duration_min, room_code, join_access, ended_at').is('ended_at', null).gte('starts_at', since).order('starts_at').limit(100),
  ]);
  const co = new Map((cos ?? []).map((c) => [c.id, c]));
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Meetings" sub="Every meeting across the group, with its voice and video link." />
      <form action={startHqMeeting} className="gl cd stg" style={{ display: 'grid', gap: 14 }}>
        <div><h3 style={{ fontSize: 19 }}>Start a meeting</h3><p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Give it a clear title, pick the company, then start. The join link appears below.</p></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(180px,260px)', gap: 12 }}>
          <div><label className="mono mut" htmlFor="mt">Meeting title</label><input id="mt" name="title" className="in" maxLength={160} placeholder="e.g. ADITH weekly standup" style={{ marginTop: 6 }} /></div>
          <div><label className="mono mut" htmlFor="mc">Company</label><select id="mc" name="company_id" required style={{ width: '100%', marginTop: 6 }}>{(cos ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}><input type="checkbox" name="open" value="yes" /> Anyone signed in with the link can join</label>
          <button className="pb pri" type="submit" style={{ height: 44, padding: '0 24px' }}>Start meeting now</button>
        </div>
      </form>
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work. Check your access and try again.</p>}
      <div className="gl cd stg"><h3 style={{ fontSize: 19 }}>Upcoming and in progress</h3>
        {(ms ?? []).map((m) => <div key={m.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: '1px solid var(--gb)', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 220px', fontSize: 15 }}>{m.title}<span className="mut" style={{ display: 'block', fontSize: 12 }}>{co.get(m.company_id)?.name} · <LocalTime iso={m.starts_at} /> · {m.duration_min} min · {m.join_access === 'signed_in' ? 'open to anyone signed in' : 'company only'}</span></span>
          <Link className="pb pri" style={{ height: 34 }} href={`/meet/${m.room_code}`}>Join</Link>
          <CopyText text={`${origin}/meet/${m.room_code}`} label="Copy link" />
          {co.get(m.company_id) && <Link className="pb" style={{ height: 34 }} href={`/c/${co.get(m.company_id)!.slug}/meetings?m=${m.id}`}>Details</Link>}
        </div>)}
        {(ms ?? []).length === 0 && <p className="mut" style={{ fontSize: 14, margin: '12px 0 0' }}>No meetings are scheduled.</p>}</div>
    </div>
  );
}
