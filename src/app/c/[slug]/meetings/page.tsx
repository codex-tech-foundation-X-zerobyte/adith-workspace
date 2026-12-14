import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffNames } from '@/lib/names';
import LocalTime from '@/components/LocalTime';
import DateTimeField from '@/components/DateTimeField';
import { PageHead } from '@/components/ws/Bits';
import CopyText from '@/components/CopyText';
import { siteOrigin } from '@/lib/origin';
import { addAction, deleteMeeting, resetMeetingLink, saveNotes, scheduleMeeting, setMeetingAccess, startMeeting, toggleAction } from './actions';

export default async function Meetings({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string; v?: string; m?: string; saved?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data } = await supabase.from('meetings').select('id, title, agenda, notes, starts_at, duration_min, location, created_by, room_code, join_access, ended_at').eq('company_id', company.id).order('starts_at', { ascending: true }).limit(300);
  const all = data ?? [], end = (m: { starts_at: string; duration_min: number }) => new Date(m.starts_at).getTime() + m.duration_min * 60000;
  const past = sp.v === 'past', upcoming = all.filter((m) => end(m) >= Date.now()), history = all.filter((m) => end(m) < Date.now()).reverse();
  const list = past ? history : upcoming, sel = list.find((m) => m.id === sp.m) ?? list[0];
  const [{ data: acts }, names, { data: canManage }] = await Promise.all([
    sel ? supabase.from('meeting_actions').select('id, title, assignee_id, due_date, done').eq('meeting_id', sel.id).order('created_at') : Promise.resolve({ data: [] as { id: string; title: string; assignee_id: string | null; due_date: string | null; done: boolean }[] }),
    staffNames(company.id), supabase.rpc('can_approve', { cid: company.id }),
  ]);
  const base = `/c/${slug}/meetings`, origin = await siteOrigin();
  return (
    <>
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
      <div className="stg" style={{ display: 'grid', gridTemplateColumns: '0.85fr 1.5fr', gap: 16, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 12 }}>
          {list.length === 0 && <div className="gl cd mut">{past ? 'No past meetings.' : 'Nothing scheduled.'}</div>}
          {list.map((m) => (
            <Link key={m.id} href={`${base}?${past ? 'v=past&' : ''}m=${m.id}`} className="gl cd" style={{ display: 'block', borderColor: m.id === sel?.id ? 'var(--bh)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span className="mono mut"><LocalTime iso={m.starts_at} /></span>{m.location && <span className="chip mut">{m.location}</span>}</div>
              <div style={{ fontSize: 20, margin: '12px 0 4px', letterSpacing: '-.01em' }}>{m.title}</div><div className="mut" style={{ fontSize: 13 }}>{m.duration_min} min</div>
            </Link>))}
        </div>
        {sel && (
          <div className="gl cd" style={{ padding: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div><div className="mono mut">{sel.location ?? 'No room'} &middot; <LocalTime iso={sel.starts_at} /></div><h2 style={{ fontSize: 32, marginTop: 10 }}>{sel.title}</h2><div className="mut" style={{ marginTop: 6 }}>{sel.duration_min} minutes</div></div>
              {(sel.created_by === user?.id || canManage) && <form action={deleteMeeting.bind(null, slug, sel.id)}><button className="pb">Delete</button></form>}
            </div>
            {sel.ended_at ? <div className="mut" style={{ marginTop: 22, fontSize: 14 }}>This meeting has ended.</div> : (
              <div className="gl" style={{ marginTop: 22, padding: 18, background: 'var(--gh)' }}>
                <div className="mono mut" style={{ marginBottom: 12 }}>Voice and video meeting</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Link className="pb pri" href={`/meet/${sel.room_code}`}>Join meeting</Link>
                  <CopyText text={`${origin}/meet/${sel.room_code}`} label="Copy link" />
                  <code style={{ fontSize: 12, overflowWrap: 'anywhere' }} className="mut">{origin}/meet/{sel.room_code}</code>
                </div>
                <div className="mut" style={{ fontSize: 13, marginTop: 10 }}>{sel.join_access === 'signed_in' ? 'Anyone who is signed in and has the link can join.' : `Only people at ${company.name} can join.`} The room opens 30 minutes before the start.</div>
                {(sel.created_by === user?.id || canManage) && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                    <form action={setMeetingAccess.bind(null, slug, sel.id)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label htmlFor="acc" className="sr">Who can join</label>
                      <select id="acc" name="access" defaultValue={sel.join_access}><option value="staff">People at this company</option><option value="signed_in">Anyone signed in with the link</option></select>
                      <button className="pb" type="submit">Save</button></form>
                    <form action={resetMeetingLink.bind(null, slug, sel.id)}><button className="pb" type="submit">Reset link</button></form>
                  </div>)}
                {sp.saved && <span style={{ color: 'var(--ac)', fontSize: 13 }}>Link reset. The old link no longer works.</span>}
              </div>)}
            <div className="mono mut" style={{ margin: '26px 0 10px' }}>Agenda</div>
            <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} className={sel.agenda ? '' : 'mut'}>{sel.agenda ?? 'No agenda.'}</div>
            <div className="mono mut" style={{ margin: '26px 0 10px' }}>Action items</div>
            {(acts ?? []).length === 0 && <div className="mut" style={{ fontSize: 14 }}>None yet.</div>}
            {(acts ?? []).map((a) => (
              <form key={a.id} action={toggleAction.bind(null, slug, sel.id, a.id, !a.done)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0' }}>
                <button className={`ckb${a.done ? ' on' : ''}`} aria-label={a.done ? `Reopen ${a.title}` : `Mark ${a.title} done`}>{a.done ? '✓' : ''}</button>
                <span style={{ flex: 1, textDecoration: a.done ? 'line-through' : 'none', color: a.done ? 'var(--mut)' : 'var(--ink)' }}>{a.title}</span>
                {a.due_date && <span className="mut" style={{ fontSize: 12 }}>{a.due_date}</span>}{a.assignee_id && <span className="chip mut">{(names.get(a.assignee_id) ?? '').split(' ')[0]}</span>}
              </form>))}
            <form action={addAction.bind(null, slug, sel.id)} style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <label htmlFor="at" className="sr">New action item</label><input id="at" name="title" className="in" style={{ flex: 1, minWidth: 200 }} placeholder="Add an action item" required maxLength={200} />
              <input name="due" type="date" className="in" style={{ width: 160 }} aria-label="Due date" />
              <button className="pb" type="submit">Add</button>
            </form>
            <div className="gl" style={{ marginTop: 24, padding: 20, background: 'var(--gh)' }}>
              <div className="mono mut" style={{ marginBottom: 10 }}>Minutes and decisions</div>
              <form action={saveNotes.bind(null, slug, sel.id)}>
                <label htmlFor="notes" className="sr">Meeting notes</label>
                <textarea id="notes" name="notes" rows={5} maxLength={20000} defaultValue={sel.notes ?? ''} placeholder="What was discussed and decided?" style={{ width: '100%' }} />
                <button className="pb" type="submit" style={{ marginTop: 10 }}>Save notes</button>{sp.saved && <span style={{ color: 'var(--ac)', marginLeft: 12 }}>Saved.</span>}
              </form>
            </div>
          </div>)}
      </div>
    </>
  );
}
