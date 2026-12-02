import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { staffNames, when } from '@/lib/names';
import AutoRefresh from '@/components/AutoRefresh';
import { initials } from '@/components/ws/Bits';
import { createChannel, postMessage } from './actions';

export default async function Chat({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ch?: string; error?: string; q?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company || !user) notFound();
  const [{ data: channels }, { data: canCreate }, names] = await Promise.all([
    supabase.from('channels').select('id, name').eq('company_id', company.id).order('name'),
    supabase.rpc('can_approve', { cid: company.id }), staffNames(company.id),
  ]);
  const list = channels ?? [];
  const current = list.find((c) => c.name === sp.ch) ?? list.find((c) => c.name === 'general') ?? list[0];
  const { data: rows } = current
    ? await (() => { const q = (sp.q ?? '').trim().slice(0, 80).replace(/[%,()\\]/g, ' '); const b = supabase.from('messages').select('id, author_id, body, created_at').eq('channel_id', current.id); return (q.length >= 2 ? b.ilike('body', `%${q}%`) : b).order('created_at', { ascending: false }).limit(100); })()
    : { data: [] as { id: string; author_id: string; body: string; created_at: string }[] };
  const messages = [...(rows ?? [])].reverse(), members = [...names.entries()];
  const access = `Everyone at ${company.name} can read and post here.`;
  return (
    <div className="cb stg">
      <AutoRefresh />
      <div className="gl" style={{ padding: 14 }}>
        <form action={`/c/${slug}/chat`} style={{ marginBottom: 10 }}>
          <input type="hidden" name="ch" value={current?.name ?? 'general'} />
          <label htmlFor="q" style={{ position: 'absolute', left: -9999 }}>Search messages</label>
          <input id="q" name="q" type="search" className="in" placeholder="Search messages" defaultValue={sp.q ?? ''} maxLength={80} />
        </form>
        <div className="sn" style={{ margin: '0 -6px' }}>
          <div className="mono mut" style={{ margin: '10px 8px 6px' }}>{company.name}</div>
          {list.map((c) => <Link key={c.id} href={`/c/${slug}/chat?ch=${c.name}`} className={`fo${c.id === current?.id ? ' on' : ''}`}><i className="dot" style={{ background: company.accent }} /><span style={{ flex: 1 }}># {c.name}</span><span style={{ fontSize: 11 }} aria-hidden="true">&#128274;</span></Link>)}
        </div>
        {canCreate && (
          <form action={createChannel.bind(null, slug)} style={{ display: 'flex', gap: 8, paddingTop: 12, borderTop: '1px solid var(--gb)' }}>
            <label htmlFor="cname" className="sr">New channel name</label>
            <input id="cname" name="name" className="in" style={{ height: 38, fontSize: 13 }} placeholder="new-channel" required pattern="[a-z0-9][a-z0-9\-]{1,38}" />
            <button className="pb" style={{ height: 38, padding: '0 14px' }} type="submit">Add</button>
          </form>)}
      </div>
      <div className="gl">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 22px', borderBottom: '1px solid var(--gb)' }}>
          <div style={{ flex: 1 }}><div style={{ fontSize: 18 }}># {current?.name ?? 'No channel'}</div><div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{access}</div></div>
          <span style={{ display: 'flex' }}>{members.slice(0, 3).map(([id, n], i) => <span key={id} className="av" style={{ marginLeft: i ? -8 : 0 }}>{initials(n)}</span>)}</span>
        </div>
        <section aria-label={`Messages in ${current?.name ?? 'channel'}`} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 22, display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="mono mut" style={{ textAlign: 'center' }}>Latest</div>
          {sp.q && <div className="mut" style={{ textAlign: 'center', fontSize: 13 }}>{messages.length} message{messages.length === 1 ? '' : 's'} matching &ldquo;{sp.q}&rdquo; in # {current?.name}. <Link href={`/c/${slug}/chat?ch=${current?.name ?? 'general'}`} style={{ color: 'var(--ac)' }}>Clear</Link></div>}
          {messages.length === 0 && <div className="mut" style={{ textAlign: 'center' }}>{sp.q ? 'No messages match.' : 'No messages yet. Say hello.'}</div>}
          {messages.map((m) => {
            const mine = m.author_id === user.id, who = mine ? 'You' : names.get(m.author_id) ?? 'Colleague';
            return (
              <div key={m.id} className="msg" style={{ flexDirection: mine ? 'row-reverse' : 'row' }}>
                <span className="av">{initials(who === 'You' ? names.get(user.id) : who)}</span>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', minWidth: 0 }}>
                  <div className="mut" style={{ fontSize: 12, margin: '0 6px 5px' }}>{who} &middot; {when(m.created_at)}</div>
                  <div className="bub" style={mine ? { background: 'var(--ac)', color: 'var(--acink)' } : { background: 'var(--gh)', border: '1px solid var(--gb)' }}>{m.body}</div>
                </div>
              </div>);
          })}
        </section>
        {current && (
          <form action={postMessage.bind(null, slug, current.name, current.id)} style={{ display: 'flex', gap: 10, padding: '14px 18px', borderTop: '1px solid var(--gb)' }}>
            <label htmlFor="body" className="sr">Message</label>
            <input id="body" name="body" className="in" style={{ flex: 1 }} placeholder={`Message # ${current.name}`} required maxLength={4000} autoComplete="off" />
            <button className="pb pri" style={{ height: 46 }} type="submit">Send</button>
          </form>)}
        {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 18px 12px' }}>That did not work. Check your access.</p>}
      </div>
      <div className="gl" style={{ padding: 20, overflowY: 'auto' }}>
        <div className="mono mut">Channel details</div>
        <h3 style={{ fontSize: 20, marginTop: 12 }}># {current?.name ?? ''}</h3>
        <p className="mut" style={{ fontSize: 14, lineHeight: 1.5, margin: '8px 0 18px' }}>{access}</p>
        <span className="chip" style={{ color: 'var(--ac)' }}>Access policy enforced</span>
        <div className="mono mut" style={{ margin: '24px 0 10px' }}>Members</div>
        <div style={{ display: 'grid', gap: 10 }}>{members.slice(0, 12).map(([id, n]) => <div key={id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}><span className="av">{initials(n)}</span>{n}</div>)}</div>
        <div className="mono mut" style={{ margin: '24px 0 10px' }}>Pinned</div>
        <div className="mut" style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', fontSize: 13, lineHeight: 1.5 }}>Channels follow the access policy of their company or project.</div>
      </div>
    </div>
  );
}
