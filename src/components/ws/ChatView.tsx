'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Avatar from './Avatar';
import LiveThread from './LiveThread';
import { startDirect, startCallFromChat, createGroup, addToGroup, leaveGroup } from '@/app/messenger-actions';
import { createChannel } from '@/app/c/[slug]/chat/actions';
import type { loadMessenger } from '@/lib/messengerData';

type Data = Awaited<ReturnType<typeof loadMessenger>>;
const when = (iso: string) => {
  const d = new Date(iso), today = new Date();
  if (d.toDateString() === today.toDateString())
    return new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(d);
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(d);
};
const Ico = ({ d }: { d: string }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

// Chat, redone (Samuel: "not impressive, especially on phone; make sidebar
// collapsible, left and right hand side"). Desktop: conversations | thread
// | details, each side collapsible. Phone: one pane at a time — list,
// then the conversation with a back button, details behind its own button.
// Composer stays at the bottom, reachable one-handed.
export default function ChatView({ base, slug, canCreate, sp, d }: {
  base: string; slug?: string; canCreate?: boolean;
  sp: { dm?: string; ch?: string; q?: string; error?: string }; d: Data;
}) {
  const cur = d.current, searching = d.q.length >= 2;
  const [view, setView] = useState<'list' | 'thread' | 'details'>(sp.dm || sp.ch ? 'thread' : 'list');
  // Collapse state is remembered per device. Details start closed on
  // narrower desktops so the conversation itself gets the room first;
  // Samuel can open either side and it stays how he left it.
  const [leftOpen, setLeftOpenState] = useState(true);
  const [rightOpen, setRightOpenState] = useState(false);
  useEffect(() => {
    try {
      const l = localStorage.getItem('adith-chat-left'), r = localStorage.getItem('adith-chat-right');
      if (l !== null) setLeftOpenState(l === '1');
      setRightOpenState(r !== null ? r === '1' : window.innerWidth >= 1500);
    } catch { /* private mode: defaults stand */ }
  }, []);
  const setLeftOpen = (v: boolean) => { setLeftOpenState(v); try { localStorage.setItem('adith-chat-left', v ? '1' : '0'); } catch {} };
  const setRightOpen = (v: boolean) => { setRightOpenState(v); try { localStorage.setItem('adith-chat-right', v ? '1' : '0'); } catch {} };
  const [filter, setFilter] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(!!sp.q);
  const unread = d.convos.reduce((n, c) => n + c.unread, 0);
  const grp = cur?.kind === 'dm' ? cur.group : null;
  const members = cur?.kind === 'ch' ? cur.members : grp?.members ?? [];
  const addable = grp ? d.directory.filter((p) => !grp.members.some((m) => m.id === p.id)) : [];
  const f = filter.trim().toLowerCase();
  const convos = useMemo(() => d.convos.filter((c) => !f || c.other_name.toLowerCase().includes(f) || (c.last_body ?? '').toLowerCase().includes(f)), [d.convos, f]);
  const channels = useMemo(() => d.channels.filter((c) => !f || c.name.toLowerCase().includes(f) || c.company.toLowerCase().includes(f)), [d.channels, f]);
  const people = useMemo(() => d.directory.filter((p) => !f || p.name.toLowerCase().includes(f)), [d.directory, f]);
  const groups = channels.reduce<Record<string, typeof channels>>((a, c) => { (a[c.company] ??= []).push(c); return a; }, {});

  return (
    <div className={`chat${leftOpen ? '' : ' no-left'}${rightOpen ? '' : ' no-right'}`} data-view={view}>
      {/* ---- left: conversations, people, channels ---- */}
      <div className="gl chat-pane chat-left">
        <div className="chat-head">
          <div className="chat-title"><b>Messages</b><span>{unread ? `${unread} unread` : 'Direct messages, groups and channels'}</span></div>
          <button type="button" className="ib chat-desk" aria-label="Hide conversation list" title="Collapse list" onClick={() => setLeftOpen(false)}>
            <Ico d="M9 4v16M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1z" />
          </button>
        </div>
        <div className="chat-search">
          <label htmlFor="chat-filter" className="sr">Filter conversations and channels</label>
          <input id="chat-filter" className="in" type="search" placeholder="Search people and channels" value={filter}
            onChange={(e) => setFilter(e.target.value)} autoComplete="off" />
        </div>
        <div className="chat-scroll">
          <div className="chat-sec">Direct messages{unread ? ` · ${unread} new` : ''}</div>
          {convos.map((c) => (
            <Link key={c.id} href={`${base}?dm=${c.id}`} onClick={() => setView('thread')}
              className={`chat-row${cur?.kind === 'dm' && cur.id === c.id ? ' on' : ''}`}>
              {c.is_group
                ? <span className="av" style={{ width: 38, height: 38 }} aria-hidden="true">#</span>
                : <Avatar name={c.other_name} url={c.avatarUrl} size={38} presence={c.presence} />}
              <span className="grow">
                <span className="nm">{c.other_name}{c.is_group && <span className="mut" style={{ fontSize: 11 }}> · group of {c.member_count}</span>}</span>
                {c.last_body && <span className="pv">{c.last_body}</span>}
              </span>
              <span style={{ display: 'grid', gap: 4, justifyItems: 'end' }}>
                <span className="when">{when(c.last_at)}</span>
                {c.unread > 0 && <span className="chat-unread" aria-label={`${c.unread} unread`}>{c.unread}</span>}
              </span>
            </Link>))}
          {convos.length === 0 && <p className="mut" style={{ fontSize: 13, margin: '4px 14px 8px' }}>{f ? 'No conversations match.' : 'No conversations yet. Start one below.'}</p>}

          <div style={{ display: 'grid', gap: 8, padding: '12px 12px 2px' }}>
            <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="pb pri" style={{ height: 44, flex: 1, padding: '0 6px', fontSize: 13 }} aria-expanded={newOpen} onClick={() => { setNewOpen(!newOpen); setGroupOpen(false); }}>+ New message</button>
            <button type="button" className="pb" style={{ height: 44, flex: 1, padding: '0 6px', fontSize: 13 }} aria-expanded={groupOpen} onClick={() => { setGroupOpen(!groupOpen); setNewOpen(false); }}>+ New group</button>
            </div>
            {newOpen && (
              <div style={{ display: 'grid', gap: 2, maxHeight: 280, overflowY: 'auto' }}>
                {people.map((p) => (
                  <form key={p.id} action={startDirect.bind(null, base, p.id)}>
                    <button type="submit" className="chat-row">
                      <Avatar name={p.name} url={p.avatarUrl} size={34} presence={p.presence} />
                      <span className="grow"><span className="nm">{p.name}</span><span className="pv">{p.companies}</span></span>
                    </button>
                  </form>))}
                {people.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 8 }}>No one else to message yet. Invite people under People.</p>}
              </div>)}
            {groupOpen && (
              <form action={createGroup.bind(null, base)} style={{ display: 'grid', gap: 8 }}>
                <label htmlFor="gtitle" className="sr">Group name</label>
                <input id="gtitle" name="title" className="in" style={{ height: 42, fontSize: 14 }} placeholder="Group name" required minLength={2} maxLength={60} />
                <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 2, maxHeight: 220, overflowY: 'auto' }}>
                  <legend className="chat-sec" style={{ margin: '4px 2px 6px' }}>Who to add</legend>
                  {d.directory.map((p) => (
                    <label key={p.id} className="chat-row" style={{ cursor: 'pointer' }}>
                      <input type="checkbox" name="member" value={p.id} />
                      <Avatar name={p.name} url={p.avatarUrl} size={30} presence={p.presence} />
                      <span className="grow"><span className="nm">{p.name}</span><span className="pv">{p.companies}</span></span>
                    </label>))}
                  {d.directory.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 8 }}>No one else to add yet.</p>}
                </fieldset>
                <button className="pb pri" style={{ height: 42 }} type="submit">Create group</button>
              </form>)}
          </div>

          {Object.entries(groups).map(([company, list]) => (
            <div key={company}>
              <div className="chat-sec">{company} channels</div>
              {list.map((c) => (
                <Link key={c.id} href={`${base}?ch=${c.id}`} onClick={() => setView('thread')}
                  className={`chat-row${cur?.kind === 'ch' && cur.id === c.id ? ' on' : ''}`}>
                  <i className="dot" style={{ background: c.accent }} aria-hidden="true" />
                  <span className="grow"><span className="nm"># {c.name}</span>
                    {c.readOnly && <span className="pv">Read-only co-founder view</span>}</span>
                </Link>))}
            </div>))}
          {canCreate && slug && (
            <form action={createChannel.bind(null, slug)} style={{ display: 'flex', gap: 8, padding: '14px 12px 4px', marginTop: 10, borderTop: '1px solid var(--gb)' }}>
              <label htmlFor="cname" className="sr">New channel name</label>
              <input id="cname" name="name" className="in" style={{ height: 42, fontSize: 14, flex: 1, minWidth: 0 }} placeholder="new-channel" required pattern="[a-z0-9][a-z0-9\-]{1,38}" />
              <button className="pb" style={{ height: 42, padding: '0 16px' }} type="submit">Add</button>
            </form>)}
        </div>
      </div>

      {/* ---- centre: the conversation ---- */}
      <div className="gl chat-pane chat-thread">
        <div className="chat-head">
          <button type="button" className="ib chat-toggle chat-desk" aria-label={leftOpen ? 'Hide conversation list' : 'Show conversation list'}
            aria-expanded={leftOpen} title={leftOpen ? 'Collapse list' : 'Show list'} onClick={() => setLeftOpen(!leftOpen)}>
            <Ico d="M9 4v16M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1z" />
          </button>
          <button type="button" className="ib chat-back" aria-label="Back to conversations" onClick={() => setView('list')}>
            <Ico d="M15 6l-6 6 6 6" />
          </button>
          {cur?.kind === 'dm' && !grp && <Avatar name={cur.title} url={cur.avatarUrl} size={38} presence={cur.presence} />}
          {grp && <span className="av" style={{ width: 38, height: 38 }} aria-hidden="true">#</span>}
          <div className="chat-title">
            <b>{cur?.title ?? 'Messages'}</b>
            <span>{cur?.subtitle ?? 'Pick a conversation or start a new message.'}</span>
          </div>
          {cur && (
            <button type="button" className="ib" aria-label="Search messages in this conversation" aria-expanded={searchOpen}
              title="Search messages" onClick={() => setSearchOpen(!searchOpen)}>
              <Ico d="M11 4a7 7 0 104.9 12L20 20.1M11 4a7 7 0 017 7" />
            </button>)}
          {cur && cur.canPost && (
            <form action={startCallFromChat.bind(null, base, cur.kind, cur.id)}>
              <button className="ib" type="submit" aria-label="Start call" title="Start call">
                <Ico d="M5 4h4l2 5-2.5 1.5a12 12 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />
              </button>
            </form>)}
          <button type="button" className="ib chat-toggle" aria-label="Conversation details" aria-expanded={rightOpen}
            title={rightOpen ? 'Collapse details' : 'Show details'}
            onClick={() => { if (window.innerWidth <= 860) setView('details'); else setRightOpen(!rightOpen); }}>
            <Ico d="M15 4v16M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1z" />
          </button>
        </div>
        {cur && searchOpen && (
          <form action={base} style={{ display: 'flex', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--gb)' }}>
            {cur.kind === 'ch'
              ? <input type="hidden" name="ch" value={cur.id} />
              : <input type="hidden" name="dm" value={cur.id} />}
            <label htmlFor="q" className="sr">Search messages in this conversation</label>
            <input id="q" name="q" type="search" className="in" placeholder="Search messages here" defaultValue={sp.q ?? ''} maxLength={80}
              style={{ height: 42, flex: 1, minWidth: 0, fontSize: 14 }} autoFocus />
            <button className="pb" type="submit" style={{ height: 42 }}>Search</button>
          </form>)}
        {cur ? (
          <>
            {searching && <div className="mut" style={{ textAlign: 'center', fontSize: 13, padding: '10px 12px 0' }}>{d.messages.length} message{d.messages.length === 1 ? '' : 's'} matching &ldquo;{d.q}&rdquo;. <Link href={cur.kind === 'ch' ? `${base}?ch=${cur.id}` : `${base}?dm=${cur.id}`} style={{ color: 'var(--ac)' }}>Clear search</Link></div>}
            <LiveThread key={`${cur.kind}:${cur.id}:${d.q}`} table={cur.kind === 'dm' ? 'direct_messages' : 'messages'}
              column={cur.kind === 'dm' ? 'conversation_id' : 'channel_id'} threadId={cur.id}
              meId={d.uid} names={d.names} avatars={d.avatars} initial={d.messages} label={cur.title}
              live={!searching} markRead={cur.kind === 'dm'} canPost={cur.canPost} />
          </>
        ) : (
          <div className="mut" style={{ flex: 1, display: 'grid', placeItems: 'center', padding: 30, textAlign: 'center' }}>
            Choose a conversation, or press New message to write to someone.
          </div>)}
        {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 18px 12px' }}>That did not work. Check your access and try again.</p>}
      </div>

      {/* ---- right: details, members, files ---- */}
      <div className="gl chat-pane chat-right">
        <div className="chat-head">
          <button type="button" className="ib chat-back" aria-label="Back to conversation" onClick={() => setView('thread')}>
            <Ico d="M15 6l-6 6 6 6" />
          </button>
          <div className="chat-title"><b>Details</b><span>{grp ? 'Group' : cur?.kind === 'dm' ? 'Direct message' : 'Channel'}</span></div>
          <button type="button" className="ib" aria-label="Hide details" title="Hide details"
            onClick={() => { if (window.innerWidth <= 860) setView('thread'); else setRightOpen(false); }}>
            <Ico d="M6 6l12 12M18 6L6 18" />
          </button>
        </div>
        <div className="chat-scroll">
          {cur?.kind === 'dm' && !grp && (
            <div style={{ display: 'grid', justifyItems: 'center', gap: 8, textAlign: 'center', padding: '6px 0 14px' }}>
              <Avatar name={cur.title} url={cur.avatarUrl} size={64} presence={cur.presence} />
              <div style={{ fontSize: 18 }}>{cur.title}</div>
              <div className="mut" style={{ fontSize: 13 }}>{cur.subtitle}</div>
            </div>)}
          {cur?.kind === 'ch' && (
            <div style={{ padding: '2px 0 12px' }}>
              <div style={{ fontSize: 19 }}>{cur.title}</div>
              <p className="mut" style={{ fontSize: 14, lineHeight: 1.5, margin: '6px 0 0' }}>{cur.subtitle}</p>
              {!cur.canPost && <span className="chip" style={{ color: 'var(--warn)', marginTop: 10, display: 'inline-block' }}>Read-only</span>}
            </div>)}
          {grp && (
            <div style={{ padding: '2px 0 12px' }}>
              <div style={{ fontSize: 19 }}>{cur?.title}</div>
              <p className="mut" style={{ fontSize: 14, lineHeight: 1.5, margin: '6px 0 0' }}>Only the people below can read this group and open its files.</p>
            </div>)}
          <span className="chip" style={{ color: 'var(--ac)' }}>{cur?.kind === 'dm' ? 'Private' : 'Access policy enforced'}</span>

          {members.length > 0 && <>
            <div className="chat-sec" style={{ marginLeft: 0 }}>Members ({members.length})</div>
            <div style={{ display: 'grid', gap: 4 }}>
              {members.map((m) => (
                <div key={m.id} className="chat-row" style={{ cursor: 'default', padding: '7px 10px' }}>
                  <Avatar name={m.name} url={m.avatarUrl} size={32} presence={m.presence} />
                  <span className="grow"><span className="nm">{m.name}{m.id === d.uid ? <span className="mut" style={{ fontSize: 12 }}> (you)</span> : null}</span>
                    <span className="pv">{m.presence === 'offline' ? 'Offline' : m.presence === 'online' ? 'Online' : m.presence === 'busy' ? 'Busy' : 'On break'}</span></span>
                </div>))}
            </div>
          </>}
          {grp && addable.length > 0 && grp.members.length < 50 && (
            <form action={addToGroup.bind(null, base, cur!.id)} style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <label htmlFor="addm" className="sr">Add someone to this group</label>
              <select id="addm" name="user" className="in" style={{ height: 42, fontSize: 14, flex: 1, minWidth: 0 }} required defaultValue="">
                <option value="" disabled>Add someone…</option>
                {addable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <button className="pb" style={{ height: 42, padding: '0 16px' }} type="submit">Add</button>
            </form>)}
          {grp && (
            <form action={leaveGroup.bind(null, base, cur!.id)} style={{ marginTop: 16 }}>
              <button className="pb" type="submit" style={{ height: 40, color: 'var(--no)' }}>Leave group</button>
            </form>)}

          <div className="chat-sec" style={{ marginLeft: 0 }}>Files in this conversation</div>
          {d.files.length === 0 && <p className="mut" style={{ fontSize: 13, margin: 0 }}>No files shared here yet.</p>}
          <div style={{ display: 'grid', gap: 8 }}>
            {d.files.slice(0, 20).map((f, i) => (
              <div key={`${f.path}${i}`} style={{ padding: '10px 12px', borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', fontSize: 13, minWidth: 0 }}>
                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                <div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{f.by} · {when(f.at)}</div>
              </div>))}
          </div>

          <div className="chat-sec" style={{ marginLeft: 0 }}>Calls</div>
          <div className="mut" style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', fontSize: 13, lineHeight: 1.5 }}>
            Start call opens a voice or video meeting and posts its link here, so the others can join with one tap.
          </div>
        </div>
      </div>
    </div>
  );
}
