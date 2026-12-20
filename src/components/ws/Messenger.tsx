import Link from 'next/link';
import { loadMessenger } from '@/lib/messengerData';
import { initials } from './Bits';
import LiveThread from './LiveThread';
import { startDirect, startCallFromChat, createGroup, addToGroup, leaveGroup } from '@/app/messenger-actions';
import { createChannel } from '@/app/c/[slug]/chat/actions';

// Messages for people and for channels. Used by HQ (all companies) and by each company.
export default async function Messenger({ base, companyId, slug, canCreate, sp }: { base: string; companyId?: string; slug?: string; canCreate?: boolean; sp: { dm?: string; ch?: string; q?: string; error?: string } }) {
  const d = await loadMessenger({ companyId, dm: sp.dm, ch: sp.ch, q: sp.q });
  const cur = d.current, searching = d.q.length >= 2;
  const groups = d.channels.reduce<Record<string, typeof d.channels>>((a, c) => { (a[c.company] ??= []).push(c); return a; }, {});
  const unread = d.convos.reduce((n, c) => n + c.unread, 0);
  const memberNames = Object.entries(d.names).sort((a,b)=>a[1].localeCompare(b[1]));
  const grp = cur?.kind === 'dm' ? cur.group : null;
  const addable = grp ? d.directory.filter((p) => !grp.members.some((m) => m.id === p.id)) : [];
  return (
    <div className="cb stg">
      <div className="gl" style={{ padding: 14, overflowY: 'auto' }}>
        <div className="mono mut" style={{ margin: '4px 8px 6px' }}>Direct messages{unread ? ` · ${unread} new` : ''}</div>
        <div className="sn" style={{ margin: '0 -6px' }}>
          {d.convos.map((c) => <Link key={c.id} href={`${base}?dm=${c.id}`} className={`fo${cur?.kind === 'dm' && cur.id === c.id ? ' on' : ''}`}>
            <span className="av" style={{ width: 26, height: 26, fontSize: 11 }} aria-hidden="true">{c.is_group ? '#' : initials(c.other_name)}</span>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.other_name}{c.is_group && <span className="mut" style={{ fontSize: 11 }}> · group of {c.member_count}</span>}</span>
              {c.last_body && <span className="mut" style={{ display: 'block', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.last_body}</span>}</span>
            {c.unread > 0 && <span className="chip" style={{ color: 'var(--ac)' }} aria-label={`${c.unread} unread`}>{c.unread}</span>}</Link>)}
          {d.convos.length === 0 && <p className="mut" style={{ fontSize: 13, margin: '4px 8px 8px' }}>No conversations yet. Start one below.</p>}
        </div>
        <details style={{ margin: '10px 0 14px' }}>
          <summary className="pb pri" style={{ height: 42, width: '100%', justifyContent: 'center', listStyle: 'none', cursor: 'pointer' }}>+ New message</summary>
          <div style={{ display: 'grid', gap: 2, marginTop: 8, maxHeight: 260, overflowY: 'auto' }}>
            {d.directory.map((p) => <form key={p.id} action={startDirect.bind(null, base, p.id)}>
              <button type="submit" className="fo" style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>
                <span className="av" style={{ width: 26, height: 26, fontSize: 11 }}>{initials(p.name)}</span><span style={{ flex: 1 }}>{p.name}<span className="mut" style={{ display: 'block', fontSize: 11 }}>{p.companies}</span></span></button></form>)}
            {d.directory.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 8 }}>No one else to message yet. Invite people under People.</p>}
          </div>
        </details>
        <details style={{ margin: '0 0 14px' }}>
          <summary className="pb" style={{ height: 42, width: '100%', justifyContent: 'center', listStyle: 'none', cursor: 'pointer' }}>+ New group</summary>
          <form action={createGroup.bind(null, base)} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
            <label htmlFor="gtitle" className="sr">Group name</label>
            <input id="gtitle" name="title" className="in" style={{ height: 38, fontSize: 13 }} placeholder="Group name" required minLength={2} maxLength={60} />
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 2, maxHeight: 220, overflowY: 'auto' }}>
              <legend className="mono mut" style={{ margin: '4px 0 6px' }}>Who to add</legend>
              {d.directory.map((p) => <label key={p.id} className="fo" style={{ cursor: 'pointer' }}><input type="checkbox" name="member" value={p.id} /><span style={{ flex: 1 }}>{p.name}<span className="mut" style={{ display: 'block', fontSize: 11 }}>{p.companies}</span></span></label>)}
              {d.directory.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 8 }}>No one else to add yet.</p>}
            </fieldset>
            <button className="pb pri" style={{ height: 38 }} type="submit">Create group</button>
          </form>
        </details>
        <form action={base} style={{ margin: '0 0 10px' }}>
          {cur?.kind === 'ch' && <input type="hidden" name="ch" value={cur.id} />}
          <label htmlFor="q" className="sr">Search messages in this channel</label>
          <input id="q" name="q" type="search" className="in" placeholder="Search this channel" defaultValue={sp.q ?? ''} maxLength={80} disabled={cur?.kind !== 'ch'} />
        </form>
        <div className="sn" style={{ margin: '0 -6px' }}>
          {Object.entries(groups).map(([company, list]) => <div key={company}>
            <div className="mono mut" style={{ margin: '10px 8px 6px' }}>{company}</div>
            {list.map((c) => <Link key={c.id} href={`${base}?ch=${c.id}`} className={`fo${cur?.kind === 'ch' && cur.id === c.id ? ' on' : ''}`}><i className="dot" style={{ background: c.accent }} /><span style={{ flex: 1 }}># {c.name}</span></Link>)}</div>)}
        </div>
        {canCreate && slug && (
          <form action={createChannel.bind(null, slug)} style={{ display: 'flex', gap: 8, paddingTop: 12, marginTop: 12, borderTop: '1px solid var(--gb)' }}>
            <label htmlFor="cname" className="sr">New channel name</label>
            <input id="cname" name="name" className="in" style={{ height: 38, fontSize: 13 }} placeholder="new-channel" required pattern="[a-z0-9][a-z0-9\-]{1,38}" />
            <button className="pb" style={{ height: 38, padding: '0 14px' }} type="submit">Add</button>
          </form>)}
      </div>

      <div className="gl">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 22px', borderBottom: '1px solid var(--gb)', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 18 }}>{cur?.title ?? 'Messages'}</div><div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{cur?.subtitle ?? 'Pick a conversation or start a new message.'}</div></div>
          {cur && <form action={startCallFromChat.bind(null, base, cur.kind, cur.id)}><button className="pb" type="submit" style={{ height: 38 }}>Start call</button></form>}
        </div>
        {cur ? (
          <>
            {searching && <div className="mut" style={{ textAlign: 'center', fontSize: 13, padding: '10px 0 0' }}>{d.messages.length} message{d.messages.length === 1 ? '' : 's'} matching &ldquo;{d.q}&rdquo;. <Link href={`${base}?ch=${cur.id}`} style={{ color: 'var(--ac)' }}>Clear search</Link></div>}
            <LiveThread key={`${cur.kind}:${cur.id}:${d.q}`} table={cur.kind === 'dm' ? 'direct_messages' : 'messages'} column={cur.kind === 'dm' ? 'conversation_id' : 'channel_id'} threadId={cur.id}
              meId={d.uid} names={d.names} initial={d.messages} label={cur.title} live={!searching} markRead={cur.kind === 'dm'} />
          </>
        ) : <div className="mut" style={{ flex: 1, display: 'grid', placeItems: 'center', padding: 30, textAlign: 'center' }}>Choose a conversation on the left, or press New message to write to someone.</div>}
        {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 18px 12px' }}>That did not work. Check your access and try again.</p>}
      </div>

      <div className="gl" style={{ padding: 20, overflowY: 'auto' }}>
        <div className="mono mut">{grp ? 'Group' : cur?.kind === 'dm' ? 'Conversation' : 'Channel details'}</div>
        <h3 style={{ fontSize: 20, marginTop: 12 }}>{cur?.title ?? ''}</h3>
        <p className="mut" style={{ fontSize: 14, lineHeight: 1.5, margin: '8px 0 18px' }}>{grp ? 'Only the people listed below can read this group and open its files.' : cur?.kind === 'dm' ? 'Only the two of you can read this conversation.' : cur?.subtitle}</p>
        <span className="chip" style={{ color: 'var(--ac)' }}>{cur?.kind === 'dm' ? 'Private' : 'Access policy enforced'}</span>
        {cur?.kind === 'dm' && grp && <>
          <div className="mono mut" style={{ margin: '24px 0 10px' }}>Members ({grp.members.length})</div>
          <div style={{ display: 'grid', gap: 10 }}>{grp.members.map((m) => <div key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}><span className="av">{initials(m.name)}</span>{m.name}{m.id === d.uid ? <span className="mut" style={{ fontSize: 12 }}> (you)</span> : null}</div>)}</div>
          {addable.length > 0 && grp.members.length < 50 && <form action={addToGroup.bind(null, base, cur.id)} style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <label htmlFor="addm" className="sr">Add someone to this group</label>
            <select id="addm" name="user" className="in" style={{ height: 38, fontSize: 13, flex: 1, minWidth: 0 }} required defaultValue=""><option value="" disabled>Add someone…</option>{addable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <button className="pb" style={{ height: 38, padding: '0 14px' }} type="submit">Add</button></form>}
          <form action={leaveGroup.bind(null, base, cur.id)} style={{ marginTop: 18 }}><button className="pb" type="submit" style={{ height: 38, color: 'var(--no)' }}>Leave group</button></form></>}
        {cur?.kind === 'ch' && <>
          <div className="mono mut" style={{ margin: '24px 0 10px' }}>Members ({memberNames.length})</div>
          <div style={{ display: 'grid', gap: 10 }}>{memberNames.map(([id, n]) => <div key={id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, minWidth: 0 }}><span className="av">{initials(n)}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n}{id === d.uid ? <span className="mut" style={{ fontSize: 12 }}> (you)</span> : null}</span></div>)}</div></>}
        <div className="mono mut" style={{ margin: '24px 0 10px' }}>Calls</div>
        <div className="mut" style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', fontSize: 13, lineHeight: 1.5 }}>Start call opens a voice or video meeting and posts its link here, so the others can join with one tap.</div>
      </div>
    </div>
  );
}
