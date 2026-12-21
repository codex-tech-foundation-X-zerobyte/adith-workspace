import { notFound } from 'next/navigation';
import PresentationBoard from '@/components/ws/PresentationBoard';
import { sessionsList } from '@/lib/presentationData';
import { clientRows } from '@/lib/clientsData';
import { createClient } from '@/lib/supabase/server';
import { startSession } from '@/app/hq/presentations/actions';

export default async function CompanyPresentations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const [{ data: isAdmin }, sessions, clients, { data: decks }] = await Promise.all([
    supabase.rpc('is_company_admin', { cid: company.id }),
    sessionsList(),
    clientRows(company.id),
    supabase.from('presentations').select('id, title, slides').order('created_at', { ascending: false }).limit(50),
  ]);
  const base = `/c/${slug}/presentations`;
  return (
    <PresentationBoard base={base} sessions={sessions} empty="Nothing is live right now. When someone starts a session for you, it shows up here.">
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work. A session needs a title (3 or more letters).</p>}
      {isAdmin && (
        <form action={startSession} className="gl cd" style={{ display: 'grid', gap: 10, maxWidth: 640 }}>
          <h3 style={{ fontSize: 19 }}>Start a session for {company.name}</h3>
          <input type="hidden" name="back" value={base} />
          <input type="hidden" name="audience" value={company.id} />
          <label className="mono mut" htmlFor="st">Title</label>
          <input id="st" name="title" required minLength={3} maxLength={120} placeholder="Project walkthrough" />
          <label className="mono mut" htmlFor="sc">Invite a client</label>
          <select id="sc" name="client">
            <option value="">No client</option>
            {clients.filter((c) => !c.disabled).map((c) => <option key={c.id} value={c.userId}>{c.name}{c.clientId ? ` (${c.clientId})` : ''}</option>)}
          </select>
          <label className="mono mut" htmlFor="sd">Deck</label>
          <select id="sd" name="deck">
            <option value="">No deck (use Dashboard, Browser, Console or Cinema)</option>
            {(decks ?? []).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
          <button className="pb pri" type="submit">Go live</button>
          <p className="mut" style={{ margin: 0, fontSize: 12 }}>An invited client joins from their client portal and watches the stage. You control everything they see.</p>
        </form>
      )}
    </PresentationBoard>
  );
}
