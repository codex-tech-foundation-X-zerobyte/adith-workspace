import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import PresentationBoard from '@/components/ws/PresentationBoard';
import { sessionsList } from '@/lib/presentationData';
import { createDeck, deleteDeck, startSession } from './actions';
import { clientRows } from '@/lib/clientsData';

export default async function PresentationBoardPage({ searchParams }: { searchParams: Promise<{ error?: string; deck?: string }> }) {
  const [sp, a, sessions, clients, { data: decks }] = await Promise.all([searchParams, getAccess(), sessionsList(), clientRows(), (await createClient()).from('presentations').select('id, title, slides').order('created_at', { ascending: false }).limit(50)]);
  return (
    <PresentationBoard base="/hq/presentations" sessions={sessions} empty="Nothing is live. Start a session below and your teams can join.">
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work. A session needs a title (3 or more letters) and a deck needs at least one slide.</p>}
      <div className="g2" style={{ alignItems: 'start' }}>
        <form action={startSession} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Start a session</h3>
          <label className="mono mut" htmlFor="st">Title</label><input id="st" name="title" required minLength={3} maxLength={120} placeholder="Q4 board review" />
          <label className="mono mut" htmlFor="sa">Who can watch</label>
          <select id="sa" name="audience"><option value="group">The whole group</option>{(a?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}</select>
          <label className="mono mut" htmlFor="sc">Invite a client (company sessions only)</label>
          <select id="sc" name="client"><option value="">No client</option>{clients.filter((c) => !c.disabled).map((c) => <option key={c.id} value={c.userId}>{c.name} — {c.company}</option>)}</select>
          <label className="mono mut" htmlFor="sd">Deck</label>
          <select id="sd" name="deck"><option value="">No deck (use Dashboard, Browser or Console)</option>{(decks ?? []).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
          <button className="pb pri" type="submit">Go live</button></form>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Decks</h3>
          <div style={{ margin: '12px 0' }}>{(decks ?? []).map((d) => <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span>{d.title}<span className="mut" style={{ fontSize: 12 }}> · {(d.slides as unknown[]).length} slides</span></span><details><summary className="pb" style={{ height: 30, color: 'var(--no)', display: 'inline-flex' }}>Delete</summary><form action={deleteDeck.bind(null, d.id)} style={{ marginTop: 6 }}><button className="pb" style={{ height: 30, color: 'var(--no)' }}>Yes, delete</button></form></details></div>)}
            {(decks ?? []).length === 0 && <div className="mut" style={{ fontSize: 14 }}>No decks yet.</div>}</div>
          <details className="npd"><summary className="pb">New deck</summary>
            <form action={createDeck} className="npf" style={{ display: 'grid', gap: 10 }}>
              <label className="mono mut" htmlFor="dt">Deck title</label><input id="dt" name="title" required minLength={3} maxLength={120} />
              <label className="mono mut" htmlFor="ds">Slides</label><textarea id="ds" name="slides" required rows={9} placeholder={'Q4 results\nRevenue up 18%\nSay thanks to the team.\n---\nHiring plan\nThree roles open'} />
              <p className="mut" style={{ margin: 0, fontSize: 12 }}>Separate slides with a line containing ---. Line 1 is the title, line 2 the subtitle, other lines are presenter notes (only you see them).</p>
              <button className="pb pri" type="submit">Save deck</button></form></details>
          {sp.deck && <p role="status" style={{ color: 'var(--ac)', fontSize: 13 }}>Deck saved.</p>}
        </div>
      </div>
    </PresentationBoard>
  );
}
