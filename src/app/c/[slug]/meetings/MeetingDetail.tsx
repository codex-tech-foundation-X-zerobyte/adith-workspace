'use client';
import { useEffect, useRef, useState } from 'react';
import { initials } from '@/components/ws/Bits';
import { meetingLive } from '@/lib/meetingLiveClient';
import PingMirabel from '@/components/PingMirabel';

export type MeetingAction = { id: string; title: string; assignee_id: string | null; due_date: string | null; done: boolean };

// Minutes + action items as a client island, so documenting never refreshes
// the page: saves happen in place, live updates from other people merge in
// without touching text being typed, and scroll/focus stay put.
export default function MeetingDetail({ slug, meetingId, initialNotes, initialActions, names }: {
  slug: string; meetingId: string; initialNotes: string; initialActions: MeetingAction[]; names: [string, string][];
}) {
  const nameOf = new Map(names);
  const draftKey = `meeting-notes-draft-${meetingId}`;
  const [notes, setNotes] = useState(initialNotes);
  const [savedNotes, setSavedNotes] = useState(initialNotes);
  const [actions, setActions] = useState(initialActions);
  const [newTitle, setNewTitle] = useState('');
  const [due, setDue] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = notes !== savedNotes;
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const savedRef = useRef(savedNotes); savedRef.current = savedNotes;

  // Restore an unsaved draft after navigation/reload instead of losing it.
  // If the minutes moved on meanwhile (e.g. a quick note from the live bar),
  // merge the draft below them rather than masking the newer record.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as { base: string; text: string };
      if (draft.text === initialNotes) return;
      if (draft.base === initialNotes) { setNotes(draft.text); setMsg('Unsaved draft restored.'); }
      else if (!initialNotes.includes(draft.text)) {
        setNotes(`${initialNotes}\n\n${draft.text}`);
        setMsg('Minutes updated while you were away — your draft is merged below them. Save to keep both.');
      }
    } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId]);

  // Live updates in place: poll the record, merge only what changed, and
  // never overwrite notes while Samuel is typing (dirty draft wins).
  useEffect(() => {
    let off = false;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      const r = await meetingLive({ op: 'detail-state', id: meetingId }).catch(() => null);
      if (off || !r?.ok || !r.actions || r.notes === undefined) return;
      setActions((cur) => (JSON.stringify(cur) === JSON.stringify(r.actions) ? cur : r.actions!));
      if (r.notes !== savedRef.current) {
        setSavedNotes(r.notes);
        if (!dirtyRef.current) setNotes(r.notes);
        else setMsg('Someone updated the minutes — your draft is untouched. Save to keep yours.');
      }
    };
    const t = setInterval(tick, 15000);
    return () => { off = true; clearInterval(t); };
  }, [slug, meetingId]);

  const editNotes = (v: string) => {
    setNotes(v);
    try { sessionStorage.setItem(draftKey, JSON.stringify({ base: savedRef.current, text: v })); } catch { /* storage unavailable */ }
  };

  const save = async () => {
    setBusy(true); setMsg('');
    const r = await meetingLive({ op: 'detail-notes', id: meetingId, notes });
    setBusy(false);
    if (r.ok) {
      setSavedNotes(notes);
      try { sessionStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
      setMsg('Saved.');
    } else setMsg(r.error ?? 'That was not saved.');
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || busy) return;
    setBusy(true);
    const r = await meetingLive({ op: 'detail-add-action', id: meetingId, title: newTitle.trim(), due: due || null });
    setBusy(false);
    if (r.ok && r.action) { setActions((cur) => [...cur, r.action!]); setNewTitle(''); setDue(''); setMsg(''); }
    else setMsg(r.error ?? 'That was not saved.');
  };

  const toggle = async (a: MeetingAction) => {
    setActions((cur) => cur.map((x) => (x.id === a.id ? { ...x, done: !x.done } : x)));
    const r = await meetingLive({ op: 'detail-toggle-action', id: meetingId, actionId: a.id, done: !a.done });
    if (!r.ok) {
      setActions((cur) => cur.map((x) => (x.id === a.id ? { ...x, done: a.done } : x)));
      setMsg(r.error ?? 'That was not saved.');
    }
  };

  const open = actions.filter((a) => !a.done).length;
  return (
    <>
      <div className="mtg-sec"><h3>Summary by Mirabel</h3></div>
      <div className="mtg-panel"><PingMirabel meetingId={meetingId} /></div>
      <div className="mtg-sec"><h3>Action items{open > 0 ? ` · ${open} open` : ''}</h3></div>
      <div style={{ display: 'grid', gap: 10 }}>
        {actions.length === 0 && <div className="mtg-empty" style={{ padding: '22px 20px' }}><b>No action items yet</b>Add the first one below so decisions turn into work.</div>}
        {actions.map((a) => (
          <div key={a.id} className="mtg-action">
            <button type="button" className={`ckb${a.done ? ' on' : ''}`} onClick={() => void toggle(a)}
              aria-label={a.done ? `Reopen ${a.title}` : `Mark ${a.title} done`}>{a.done ? '✓' : ''}</button>
            <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', textDecoration: a.done ? 'line-through' : 'none', color: a.done ? 'var(--mut)' : 'var(--ink)' }}>{a.title}</span>
            {a.due_date && <span className="mtg-chip">Due {a.due_date}</span>}
            {a.assignee_id && nameOf.get(a.assignee_id) && <span className="mtg-host"><span className="av" aria-hidden="true">{initials(nameOf.get(a.assignee_id))}</span><b style={{ fontSize: 13 }}>{nameOf.get(a.assignee_id)!.split(' ')[0]}</b></span>}
          </div>))}
      </div>
      <form onSubmit={add} style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <label htmlFor="at" className="sr">New action item</label>
        <input id="at" className="in" style={{ flex: 1, minWidth: 200 }} placeholder="Add an action item" required maxLength={200}
          value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
        <input type="date" className="in" style={{ width: 160 }} aria-label="Due date" value={due} onChange={(e) => setDue(e.target.value)} />
        <button className="pb" type="submit" disabled={busy}>Add</button>
      </form>
      <div className="mtg-sec"><h3>Minutes and decisions{dirty ? ' · unsaved draft' : ''}</h3></div>
      <div className="mtg-panel">
        <label htmlFor="notes" className="sr">Meeting notes</label>
        <textarea id="notes" rows={5} maxLength={20000} value={notes} onChange={(e) => editNotes(e.target.value)}
          placeholder="What was discussed and decided?" style={{ width: '100%' }} />
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
          <button className="pb" type="button" onClick={() => void save()} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save notes'}</button>
          {msg && <span role="status" style={{ color: msg.includes('not') ? 'var(--no)' : 'var(--ac)', fontSize: 13.5 }}>{msg}</span>}
        </div>
      </div>
    </>
  );
}
