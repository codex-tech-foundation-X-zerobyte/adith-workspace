'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';

type Attachment = { path: string; name: string; size: number };
type Msg = { id: string; author_id: string; body: string; created_at: string; attachments?: Attachment[] };
const MAX_FILES = 5, MAX_BYTES = 10485760;
const OK_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'application/zip', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'];
const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx';
const IMG = /\.(png|jpe?g|gif|webp)$/i;
const sizeText = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const cleanName = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '').slice(-80) || 'file';
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const time = (iso: string) => new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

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

// A conversation that updates by itself: new messages arrive live, with a quiet check every few seconds as a backup, and sending shows up at once.
export default function LiveThread({ table, column, threadId, meId, names, initial, label, live = true, markRead = false }: {
  table: 'messages' | 'direct_messages'; column: 'channel_id' | 'conversation_id'; threadId: string; meId: string; names: Record<string, string>;
  initial: Msg[]; label: string; live?: boolean; markRead?: boolean;
}) {
  const supabase = browserClient();
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const pick = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const lastAt = useRef(initial.at(-1)?.created_at ?? '1970-01-01T00:00:00Z');
  const sendRef = useRef(false);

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

  useEffect(() => { if (markRead) void supabase.rpc('mark_conversation_read', { p_conv: threadId }); }, [markRead, supabase, threadId]);
  useEffect(() => {
    if (!live) return;
    const ch = supabase.channel(`live:${table}:${threadId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `${column}=eq.${threadId}` }, (p: { new: unknown }) => add([p.new as Msg]))
      .subscribe();
    const poll = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const { data } = await supabase.from(table).select('id, author_id, body, created_at, attachments').eq(column, threadId).gt('created_at', lastAt.current).order('created_at').limit(100);
      if (data?.length) add(data as Msg[]);
    }, 5000);
    return () => { clearInterval(poll); void supabase.removeChannel(ch); };
  }, [supabase, table, column, threadId, live, add]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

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

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if ((!body && files.length === 0) || sendRef.current) return;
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
    setText(''); setFiles([]); add([data as Msg]);
  };

  return (
    <>
      <section aria-label={`Messages in ${label}`} aria-live="polite" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: 22, display: 'grid', gap: 16, alignContent: 'start' }}>
        {msgs.length === 0 && <div className="mut" style={{ textAlign: 'center' }}>{live ? 'No messages yet. Say hello.' : 'No messages match.'}</div>}
        {msgs.map((m) => {
          const mine = m.author_id === meId, who = mine ? 'You' : names[m.author_id] ?? 'Colleague';
          return (
            <div key={m.id} className="msg" style={{ flexDirection: mine ? 'row-reverse' : 'row' }}>
              <span className="av">{initials(mine ? names[meId] ?? 'You' : who)}</span>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', minWidth: 0 }}>
                <div className="mut" style={{ fontSize: 12, margin: '0 6px 5px' }}>{who} &middot; {time(m.created_at)}</div>
                {m.body && <div className="bub" style={mine ? { background: 'var(--ac)', color: 'var(--acink)' } : { background: 'var(--gh)', border: '1px solid var(--gb)' }}><Text body={m.body} /></div>}
                {(m.attachments?.length ?? 0) > 0 && <Files list={m.attachments!} mine={mine} />}
              </div>
            </div>);
        })}
        <div ref={end} />
      </section>
      {live && (
        <form onSubmit={send} style={{ borderTop: '1px solid var(--gb)', padding: '14px 18px', display: 'grid', gap: 10, flex: 'none', background: 'var(--gl)' }}>
          {files.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{files.map((f, i) => <span key={`${f.name}${i}`} className="chip" style={{ maxWidth: 220 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span><button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))} style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: '0 0 0 8px' }}>&times;</button></span>)}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <input ref={pick} type="file" multiple accept={ACCEPT} onChange={choose} className="sr" tabIndex={-1} aria-hidden="true" />
            <button type="button" className="pb" style={{ height: 46, padding: '0 14px' }} onClick={() => pick.current?.click()} aria-label="Attach files" title="Attach files (up to 5, 10 MB each)">Attach</button>
            <label htmlFor="live-body" className="sr">Message</label>
            <input id="live-body" className="in" style={{ flex: 1 }} placeholder={`Message ${label}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} autoComplete="off" />
            <button className="pb pri" style={{ height: 46 }} type="submit" disabled={sending || (!text.trim() && files.length === 0)}>{sending ? (files.length ? 'Uploading…' : 'Sending…') : 'Send'}</button>
          </div>
        </form>)}
      {error && <p role="alert" style={{ color: 'var(--no)', margin: '0 18px 12px' }}>{error}</p>}
    </>
  );
}
