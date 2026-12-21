'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';
import Avatar from './Avatar';

type Attachment = { path: string; name: string; size: number };
type Msg = { id: string; author_id: string; body: string; created_at: string; attachments?: Attachment[] };
type Reaction = { message_id: string; user_id: string; emoji: string };
const MAX_FILES = 5, MAX_BYTES = 10485760;
const OK_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'application/zip', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'];
const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx';
const IMG = /\.(png|jpe?g|gif|webp)$/i;
const EMOJIS = ['👍', '❤️', '😂', '🎉', '👀', '🙏'];
const sizeText = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const cleanName = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '').slice(-80) || 'file';
const clock = (iso: string) => new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayLabel = (iso: string) => {
  const d = new Date(iso), today = new Date(), yday = new Date(Date.now() - 864e5);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, yday)) return 'Yesterday';
  return new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
};

// Turns web addresses in a message into links (and nothing else: message text is never treated as markup).
function Text({ body }: { body: string }) {
  return <>{body.split(/(https?:\/\/[^\s]+)/g).map((part, i) => /^https?:\/\//.test(part)
    ? <a key={i} href={part} target={/\/meet\/[0-9a-f-]+$/i.test(part) ? undefined : '_blank'} rel="noopener noreferrer" style={{ textDecoration: 'underline', overflowWrap: 'anywhere' }}>{part}</a>
    : <span key={i}>{part}</span>)}</>;
}

// One attached file. Files are private: each click asks for a short-lived link, so only people in the conversation can open them.
function Files({ list, mine }: { list: Attachment[]; mine: boolean }) {
  const supabase = browserClient();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [bad, setBad] = useState('');
  useEffect(() => {
    let off = false;
    list.filter((f) => IMG.test(f.name)).forEach(async (f) => {
      const { data } = await supabase.storage.from('chat-files').createSignedUrl(f.path, 3600);
      if (data?.signedUrl && !off) setThumbs((t) => ({ ...t, [f.path]: data.signedUrl }));
    });
    return () => { off = true; };
  }, [list, supabase]);
  const open = async (f: Attachment) => {
    setBad('');
    const { data, error } = await supabase.storage.from('chat-files').createSignedUrl(f.path, 60, { download: f.name });
    if (error || !data?.signedUrl) { setBad('This file could not be opened.'); return; }
    const a = document.createElement('a'); a.href = data.signedUrl; a.rel = 'noopener noreferrer'; a.click();
  };
  return (
    <div style={{ display: 'grid', gap: 8, marginTop: 8, justifyItems: mine ? 'end' : 'start' }}>
      {list.map((f) => thumbs[f.path]
        ? <button key={f.path} type="button" onClick={() => open(f)} aria-label={`Download ${f.name}`} style={{ padding: 0, border: '1px solid var(--gb)', borderRadius: 14, overflow: 'hidden', background: 'var(--gh)', cursor: 'pointer', maxWidth: 260 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbs[f.path]} alt={f.name} style={{ display: 'block', maxWidth: '100%', maxHeight: 200 }} /></button>
        : <button key={f.path} type="button" className="pb" onClick={() => open(f)} style={{ height: 38, padding: '0 14px', maxWidth: 280 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span><span className="mut" style={{ fontSize: 11, marginLeft: 8, flex: 'none' }}>{sizeText(f.size)}</span></button>)}
      {bad && <span role="alert" style={{ color: 'var(--no)', fontSize: 12 }}>{bad}</span>}
    </div>);
}

// A conversation that updates by itself: grouped bubbles with day
// separators, profile pictures, reactions, a typing line, and a composer
// that stays reachable one-handed on a phone. Read-only co-founders get
// no composer and no reactions in another company's channel (the database
// refuses both too).
export default function LiveThread({ table, column, threadId, meId, names, avatars, initial, label, live = true, markRead = false, canPost = true }: {
  table: 'messages' | 'direct_messages'; column: 'channel_id' | 'conversation_id'; threadId: string; meId: string;
  names: Record<string, string>; avatars?: Record<string, string | null>;
  initial: Msg[]; label: string; live?: boolean; markRead?: boolean; canPost?: boolean;
}) {
  const supabase = browserClient();
  const kind = table === 'messages' ? 'channel' : 'dm';
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [typing, setTyping] = useState<string[]>([]);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const pick = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const lastAt = useRef(initial.at(-1)?.created_at ?? '1970-01-01T00:00:00Z');
  const sendRef = useRef(false);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastTypingSent = useRef(0);
  const chanRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const add = useCallback((rows: Msg[]) => {
    setMsgs((prev) => {
      const seen = new Set(prev.map((m) => m.id)), fresh = rows.filter((r) => !seen.has(r.id));
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh].sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
    const newest = rows.map((r) => r.created_at).sort().at(-1);
    if (newest && newest > lastAt.current) lastAt.current = newest;
    if (markRead && rows.some((r) => r.author_id !== meId)) void supabase.rpc('mark_conversation_read', { p_conv: threadId });
  }, [markRead, meId, supabase, threadId]);

  const loadReactions = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const { data } = await supabase.from('chat_reactions').select('message_id, user_id, emoji')
      .eq('kind', kind).in('message_id', ids.slice(-100));
    if (data) setReactions(data as Reaction[]);
  }, [supabase, kind]);

  useEffect(() => { if (markRead) void supabase.rpc('mark_conversation_read', { p_conv: threadId }); }, [markRead, supabase, threadId]);
  useEffect(() => { void loadReactions(initial.map((m) => m.id)); }, [initial, loadReactions]);

  useEffect(() => {
    if (!live) return;
    const ch = supabase.channel(`live:${table}:${threadId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `${column}=eq.${threadId}` }, (p: { new: unknown }) => add([p.new as Msg]))
      .on('broadcast', { event: 'typing' }, (p: { payload: { id: string; name: string } }) => {
        if (!p.payload || p.payload.id === meId) return;
        setTyping((t) => (t.includes(p.payload.name) ? t : [...t, p.payload.name]));
        clearTimeout(typingTimers.current[p.payload.id]);
        typingTimers.current[p.payload.id] = setTimeout(
          () => setTyping((t) => t.filter((n) => n !== p.payload.name)), 3500);
      })
      .subscribe();
    chanRef.current = ch;
    const poll = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const { data } = await supabase.from(table).select('id, author_id, body, created_at, attachments').eq(column, threadId).gt('created_at', lastAt.current).order('created_at').limit(100);
      if (data?.length) add(data as Msg[]);
    }, 15000);
    const reactPoll = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setMsgs((cur) => { void loadReactions(cur.map((m) => m.id)); return cur; });
    }, 20000);
    return () => { clearInterval(poll); clearInterval(reactPoll); void supabase.removeChannel(ch); chanRef.current = null; };
  }, [supabase, table, column, threadId, live, add, loadReactions, meId]);

  // Keep the newest message in view, but never yank someone reading history.
  const firstRender = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 240;
    if (firstRender.current || nearBottom) { end.current?.scrollIntoView({ block: 'end' }); setUnseen(0); }
    else setUnseen((n) => n + 1);
    firstRender.current = false;
  }, [msgs.length]);

  const react = async (m: Msg, emoji: string) => {
    setPickerFor(null);
    if (!canPost) return;
    const mine = reactions.some((r) => r.message_id === m.id && r.user_id === meId && r.emoji === emoji);
    // optimistic, then confirm with the database
    setReactions((r) => mine
      ? r.filter((x) => !(x.message_id === m.id && x.user_id === meId && x.emoji === emoji))
      : [...r, { message_id: m.id, user_id: meId, emoji }]);
    const { error: err } = mine
      ? await supabase.from('chat_reactions').delete().eq('kind', kind).eq('message_id', m.id).eq('user_id', meId).eq('emoji', emoji)
      : await supabase.from('chat_reactions').insert({ kind, message_id: m.id, user_id: meId, emoji });
    if (err) { setError('That reaction was not saved.'); void loadReactions(msgs.map((x) => x.id)); }
  };

  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = [...files], problems: string[] = [];
    for (const f of Array.from(e.target.files ?? [])) {
      if (next.length >= MAX_FILES) { problems.push(`Up to ${MAX_FILES} files per message.`); break; }
      if (!OK_TYPES.includes(f.type)) problems.push(`${f.name}: this kind of file is not allowed.`);
      else if (f.size < 1 || f.size > MAX_BYTES) problems.push(`${f.name}: files must be under 10 MB.`);
      else next.push(f);
    }
    e.target.value = ''; setFiles(next); setError(problems.join(' '));
  };

  const onType = (v: string) => {
    setText(v);
    const el = area.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(168, el.scrollHeight)}px`; }
    const now = Date.now();
    if (v && now - lastTypingSent.current > 2000) {
      lastTypingSent.current = now;
      void chanRef.current?.send({ type: 'broadcast', event: 'typing', payload: { id: meId, name: names[meId] ?? 'Someone' } });
    }
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if ((!body && files.length === 0) || sendRef.current || !canPost) return;
    sendRef.current = true; setSending(true); setError('');
    const uploaded: Attachment[] = [];
    for (const f of files) {
      const path = `${threadId}/${crypto.randomUUID()}-${cleanName(f.name)}`;
      const { error: up } = await supabase.storage.from('chat-files').upload(path, f, { contentType: f.type, upsert: false });
      if (up) {
        if (uploaded.length) await supabase.storage.from('chat-files').remove(uploaded.map((u) => u.path));
        sendRef.current = false; setSending(false); setError(`${f.name} could not be uploaded. Nothing was sent; try again.`); return;
      }
      uploaded.push({ path, name: f.name.slice(0, 120), size: f.size });
    }
    const { data, error: err } = await supabase.from(table).insert({ [column]: threadId, author_id: meId, body, attachments: uploaded }).select('id, author_id, body, created_at, attachments').single();
    sendRef.current = false; setSending(false);
    if (err || !data) { if (uploaded.length) await supabase.storage.from('chat-files').remove(uploaded.map((u) => u.path)); setError('Your message was not sent. Check your connection and try again.'); return; }
    setText(''); setFiles([]);
    if (area.current) { area.current.style.height = 'auto'; area.current.focus(); }
    add([data as Msg]);
  };

  const byMessage = useMemo(() => {
    const map = new Map<string, { emoji: string; count: number; mine: boolean }[]>();
    for (const r of reactions) {
      const list = map.get(r.message_id) ?? [];
      const hit = list.find((x) => x.emoji === r.emoji);
      if (hit) { hit.count++; if (r.user_id === meId) hit.mine = true; }
      else list.push({ emoji: r.emoji, count: 1, mine: r.user_id === meId });
      map.set(r.message_id, list);
    }
    return map;
  }, [reactions, meId]);

  let lastDay = '';
  return (
    <>
      <section ref={box} aria-label={`Messages in ${label}`} aria-live="polite" className="chat-scroll chat-msgs"
        onScroll={() => { const el = box.current; if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) setUnseen(0); }}>
        {msgs.length === 0 && <div className="mut" style={{ textAlign: 'center', padding: '28px 12px' }}>{live ? 'No messages yet. Say hello.' : 'No messages match.'}</div>}
        {msgs.map((m, i) => {
          const mine = m.author_id === meId, who = mine ? 'You' : names[m.author_id] ?? 'Colleague';
          const day = dayLabel(m.created_at);
          const showDay = day !== lastDay; lastDay = day;
          const prev = msgs[i - 1];
          const grouped = !showDay && prev && prev.author_id === m.author_id
            && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60000;
          const reacts = byMessage.get(m.id) ?? [];
          return (
            <div key={m.id} style={{ display: 'grid', gap: 14 }}>
              {showDay && <div className="chat-day"><span>{day}</span></div>}
              <div className={`chat-msg${mine ? ' mine' : ''}${grouped ? ' grouped' : ''}`}>
                {!grouped
                  ? <Avatar name={mine ? names[meId] ?? 'You' : who} url={avatars?.[m.author_id]} size={32} />
                  : <span style={{ width: 32, flex: 'none' }} aria-hidden="true" />}
                <div className="col">
                  {!grouped && <div className="chat-meta">{who} · {clock(m.created_at)}</div>}
                  {m.body && <div className="chat-bub"><Text body={m.body} /></div>}
                  {(m.attachments?.length ?? 0) > 0 && <Files list={m.attachments!} mine={mine} />}
                  {(reacts.length > 0 || canPost) && (
                    <div className="chat-react">
                      {reacts.map((r) => (
                        <button key={r.emoji} type="button" className={r.mine ? 'mine' : ''} disabled={!canPost}
                          aria-label={`${r.emoji} ${r.count}${r.mine ? ', you reacted' : ''}`}
                          onClick={() => void react(m, r.emoji)}>{r.emoji} {r.count}</button>
                      ))}
                      {canPost && (pickerFor === m.id
                        ? EMOJIS.map((e) => (
                            <button key={e} type="button" aria-label={`React ${e}`} onClick={() => void react(m, e)}>{e}</button>))
                        : <button type="button" className="add" aria-label="Add reaction" onClick={() => setPickerFor(m.id)}>+ React</button>)}
                    </div>
                  )}
                </div>
              </div>
            </div>);
        })}
        <div ref={end} />
        {unseen > 0 && <button type="button" className="chat-newpill" onClick={() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); setUnseen(0); }}>{unseen} new message{unseen === 1 ? '' : 's'} — jump down</button>}
      </section>
      <div className="chat-typing" aria-live="polite">
        {typing.length > 0 && `${typing.join(', ')} ${typing.length === 1 ? 'is' : 'are'} typing…`}
      </div>
      {live && (canPost ? (
        <form onSubmit={send} className="chat-composer">
          <div className="cbox">
            {files.length > 0 && <div className="files">{files.map((f, i) => <span key={`${f.name}${i}`} className="chip" style={{ maxWidth: 240 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span><button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))} style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: '0 0 0 8px' }}>&times;</button></span>)}</div>}
            <label htmlFor="live-body" className="sr">Message</label>
            <textarea id="live-body" ref={area} rows={1} placeholder={`Message ${label}`}
              value={text} onChange={(e) => onType(e.target.value)} maxLength={4000} autoComplete="off"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <div className="tools">
              <input ref={pick} type="file" multiple accept={ACCEPT} onChange={choose} className="sr" tabIndex={-1} aria-hidden="true" />
              <button type="button" className="attach" onClick={() => pick.current?.click()} aria-label="Attach files" title="Attach files (up to 5, 10 MB each)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.5l-8.5 8.5a5.5 5.5 0 01-7.8-7.8L13 5a3.7 3.7 0 015.2 5.2l-8.2 8.2a1.85 1.85 0 01-2.6-2.6L14 9" /></svg>
                <span className="attach-label">Attach</span>
              </button>
              <span className="hint">Enter to send · Shift+Enter for a new line</span>
              <button className="send" type="submit" disabled={sending || (!text.trim() && files.length === 0)}>
                {sending ? (files.length ? 'Uploading…' : 'Sending…') : 'Send'}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" /></svg>
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="chat-composer" role="note">
          <p className="mut" style={{ margin: 0, fontSize: 14, textAlign: 'center' }}>
            Read-only here. Co-founders can read this company&apos;s chat; posting is for its own staff, or a co-founder the owner has granted write access.
          </p>
        </div>
      ))}
      {error && <p role="alert" style={{ color: 'var(--no)', margin: '0 18px 12px' }}>{error}</p>}
    </>
  );
}
