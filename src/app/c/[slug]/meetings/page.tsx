import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffNames } from '@/lib/names';
import LocalTime from '@/components/LocalTime';
import DateTimeField from '@/components/DateTimeField';
import { PageHead } from '@/components/ws/Bits';
import Avatar from '@/components/ws/Avatar';
import { avatarMap } from '@/lib/avatars';
import CopyText from '@/components/CopyText';
import { siteOrigin } from '@/lib/origin';
import { deleteMeeting, resetMeetingLink, scheduleMeeting, setMeetingAccess, startMeeting } from './actions';
import MeetingDetail from './MeetingDetail';

type Meeting = { id: string; title: string; agenda: string | null; notes: string | null; starts_at: string; duration_min: number; location: string | null; created_by: string | null; room_code: string; join_access: string; ended_at: string | null; scope: string };

// Status shown on the cards: live now, opening soon (room opens 30 minutes early), upcoming, or over.
function statusOf(m: Meeting) {
  const start = new Date(m.starts_at).getTime(), end = start + m.duration_min * 60000, now = Date.now();
  if (m.ended_at || end < now) return { key: 'past', label: m.ended_at ? 'Ended' : 'Past' };
  if (start <= now) return { key: 'live', label: 'Live now' };
  if (start - now <= 30 * 60000) return { key: 'soon', label: 'Room open' };
  return { key: 'upcoming', label: 'Upcoming' };
}

export default async function Meetings({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string; v?: string; m?: string; saved?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  // This company's meetings, plus general group meetings hosted by the
  // ADITH general group (everyone at ADITH can see and join those).
  const { data } = await supabase.from('meetings').select('id, title, agenda, notes, starts_at, duration_min, location, created_by, room_code, join_access, ended_at, scope').or(`company_id.eq.${company.id},scope.eq.general`).order('starts_at', { ascending: true }).limit(300);
  const all = (data ?? []) as Meeting[], end = (m: Meeting) => new Date(m.starts_at).getTime() + m.duration_min * 60000;
  const past = sp.v === 'past', upcoming = all.filter((m) => end(m) >= Date.now()), history = all.filter((m) => end(m) < Date.now()).reverse();
  const list = past ? history : upcoming, sel = list.find((m) => m.id === sp.m) ?? list[0];
  const [{ data: acts }, names, { data: canManage }] = await Promise.all([
    sel ? supabase.from('meeting_actions').select('id, title, assignee_id, due_date, done').eq('meeting_id', sel.id).order('created_at') : Promise.resolve({ data: [] as { id: string; title: string; assignee_id: string | null; due_date: string | null; done: boolean }[] }),
    staffNames(company.id), supabase.rpc('can_approve', { cid: company.id }),
  ]);
  const base = `/c/${slug}/meetings`, origin = await siteOrigin();
  const hostName = sel?.created_by ? names.get(sel.created_by) : undefined;
  const hostAvatars = await avatarMap([sel?.created_by]);
  const selGeneral = sel?.scope === 'general';
  const { data: isHq } = selGeneral ? await supabase.rpc('can_approve', { cid: null }) : { data: false };
  const canManageSel = sel ? sel.created_by === user?.id || (selGeneral ? !!isHq : !!canManage) : false;
  const selStatus = sel ? statusOf(sel) : null;
  return (
    <div className="mtg">
      <PageHead title="Meetings" sub="Boardroom, company rooms and shared rooms, with minutes and decisions."
        right={<div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><div className="seg"><Link href={base} className={past ? '' : 'on'}>Upcoming</Link><Link href={`${base}?v=past`} className={past ? 'on' : ''}>Past</Link></div>
<form action={startMeeting.bind(null, slug)}><button className="pb pri" type="submit">Start meeting now</button></form>
<details className="npd" open={!!sp.error}>
        <summary className="pb pri">Schedule meeting</summary>
        <form action={scheduleMeeting.bind(null, slug)} style={{ display: 'grid', gap: 12, marginTop: 18, maxWidth: 720 }} className="npf">
          <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>Meeting title</label><input id="title" name="title" className="in" required minLength={3} maxLength={160} />
          <div className="row2"><DateTimeField label="Starts" /><div><label htmlFor="duration" className="mut" style={{ fontSize: 13 }}>Length in minutes</label><input id="duration" name="duration" type="number" min={5} max={720} defaultValue={30} /></div><div><label htmlFor="location" className="mut" style={{ fontSize: 13 }}>Room or link</label><input id="location" name="location" maxLength={300} /></div></div>
          <label htmlFor="agenda" className="mut" style={{ fontSize: 13 }}>Agenda (optional)</label><textarea id="agenda" name="agenda" rows={3} maxLength={4000} />
          <label htmlFor="access" className="mut" style={{ fontSize: 13 }}>Who can join with the link</label>
          <select id="access" name="access" defaultValue="staff"><option value="staff">People at this company</option><option value="signed_in">Anyone signed in who has the link</option></select>
          {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>That did not work. Check the details and your access.</p>}
          <button className="pb pri" type="submit" style={{ width: 'fit-content' }}>Schedule meeting</button>
        </form>
      </details>
        </div>} />
      <div className="stg mtg-grid">
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {list.length === 0 && (
            <div className="mtg-empty">
              <b>{past ? 'No past meetings yet' : 'Nothing scheduled'}</b>
              {past ? 'Meetings that have finished will appear here with their minutes and decisions.' : 'Schedule a meeting above, or start one now and share the join link.'}
            </div>)}
          {list.map((m) => {
            const st = statusOf(m), d = new Date(m.starts_at), host = m.created_by ? names.get(m.created_by) : undefined;
            return (
            <Link key={m.id} href={`${base}?${past ? 'v=past&' : ''}m=${m.id}`} className={`mtg-item${m.id === sel?.id ? ' on' : ''}`} aria-current={m.id === sel?.id ? 'true' : undefined}>
              <div className="mtg-date" aria-hidden="true"><span>{d.toLocaleDateString('en', { month: 'short' })}</span><b>{d.getDate()}</b><span>{d.toLocaleDateString('en', { weekday: 'short' })}</span></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="mono mut"><LocalTime iso={m.starts_at} /></span>
                  <span className={`mtg-chip ${st.key}`}><i />{st.label}</span>
                </div>
                {m.scope === 'general' && <div style={{ marginTop: 8 }}><span className="mtg-chip">General group meeting</span></div>}
                <div style={{ fontSize: 19, fontWeight: 500, margin: '10px 0 6px', letterSpacing: '-.015em', overflowWrap: 'anywhere' }}>{m.title}</div>
                <div className="mtg-meta">
                  <span><b>{m.duration_min} min</b></span>
                  {m.location && <span>{m.location}</span>}
                  {m.scope === 'general' ? <span>Hosted by <b>ADITH general group</b></span> : host && <span>Hosted by <b>{host}</b></span>}
                </div>
              </div>
            </Link>); })}
        </div>
        {sel && selStatus && (
          <div className="mtg-card" style={{ padding: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'start' }}>
              <div style={{ minWidth: 0 }}>
                <span className={`mtg-chip ${selStatus.key}`}><i />{selStatus.label}</span>{selGeneral && <> <span className="mtg-chip">General group meeting</span></>}
                <h2 style={{ fontSize: 32, margin: '14px 0 0', overflowWrap: 'anywhere' }}>{sel.title}</h2>
                <div className="mtg-meta" style={{ marginTop: 12 }}>
                  <span><LocalTime iso={sel.starts_at} /></span>
                  <span><b>{sel.duration_min} minutes</b></span>
                  <span>{sel.location ?? 'No room set'}</span>
                  {selGeneral
                    ? <span className="mtg-host"><span className="av" aria-hidden="true">AD</span>Hosted by <b>ADITH general group</b>{hostName ? <> · called by <b>{hostName}</b></> : null}</span>
                    : hostName && <span className="mtg-host"><Avatar name={hostName} url={sel?.created_by ? hostAvatars.get(sel.created_by) : null} size={30} />Hosted by <b>{hostName}</b></span>}
                </div>
              </div>
              {canManageSel && <form action={deleteMeeting.bind(null, slug, sel.id)}><button className="pb">Delete</button></form>}
            </div>
            {sel.ended_at ? <div className="mtg-panel mut" style={{ marginTop: 24, fontSize: 14 }}>This meeting has ended. Its agenda, action items and minutes stay below.</div> : (
              <div className="mtg-panel" style={{ marginTop: 24 }}>
                <div className="mono mut" style={{ marginBottom: 14 }}>Voice and video meeting</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
                  <Link className="pb pri" href={`/meet/${sel.room_code}`}>Join meeting</Link>
                  <CopyText text={`${origin}/meet/${sel.room_code}`} label="Copy link" />
                </div>
                <div className="mtg-link"><code>{origin}/meet/{sel.room_code}</code></div>
                <div className="mut" style={{ fontSize: 13, marginTop: 12 }}>{sel.join_access === 'signed_in' ? 'Anyone who is signed in and has the link can join.' : sel.join_access === 'link' ? 'Anyone with the link can join, including guests.' : selGeneral ? 'Everyone at ADITH can join this general group meeting.' : `Only people at ${company.name} can join.`} The room opens 30 minutes before the start.</div>
                {canManageSel && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--mtg-bd)' }}>
                    <form action={setMeetingAccess.bind(null, slug, sel.id)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label htmlFor="acc" className="sr">Who can join</label>
                      <select id="acc" name="access" defaultValue={sel.join_access}><option value="staff">People at this company</option><option value="signed_in">Anyone signed in with the link</option></select>
                      <button className="pb" type="submit">Save</button></form>
                    <form action={resetMeetingLink.bind(null, slug, sel.id)}><button className="pb" type="submit">Reset link</button></form>
                  </div>)}
                {sp.saved && <span style={{ color: 'var(--ac)', fontSize: 13 }}>Link reset. The old link no longer works.</span>}
              </div>)}
            <div className="mtg-sec"><h3>Agenda</h3></div>
            <div className="mtg-panel" style={{ lineHeight: 1.65 }}>{sel.agenda ? <RichText text={sel.agenda} /> : <span className="mut">No agenda was set for this meeting.</span>}</div>
            <MeetingDetail key={sel.id} slug={slug} meetingId={sel.id} initialNotes={sel.notes ?? ''}
              initialActions={(acts ?? []) as { id: string; title: string; assignee_id: string | null; due_date: string | null; done: boolean }[]}
              names={[...names.entries()]} />
          </div>)}
        {!sel && list.length > 0 && <div className="mtg-empty"><b>Pick a meeting</b>Choose one from the list to see its agenda, join link and minutes.</div>}
      </div>
    </div>
  );
}
