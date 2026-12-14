'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';

type Msg = { id: string; author_id: string; body: string; created_at: string };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
const time = (iso: string) => new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

// Turns web addresses in a message into links (and nothing else: message text is never treated as markup).
function Text({ body }: { body: string }) {
  return <>{body.split(/(https?:\/\/[^\s]+)/g).map((part, i) => /^https?:\/\//.test(part)
    ? <a key={i} href={part} target={/\/meet\/[0-9a-f-]+$/i.test(part) ? undefined : '_blank'} rel="noopener noreferrer" style={{ textDecoration: 'underline', overflowWrap: 'anywhere' }}>{part}</a>
    : <span key={i}>{part}</span>)}</>;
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
      const { data } = await supabase.from(table).select('id, author_id, body, created_at').eq(column, threadId).gt('created_at', lastAt.current).order('created_at').limit(100);
      if (data?.length) add(data as Msg[]);
    }, 5000);
    return () => { clearInterval(poll); void supabase.removeChannel(ch); };
  }, [supabase, table, column, threadId, live, add]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sendRef.current) return;
    sendRef.current = true; setSending(true); setError('');
    const { data, error: err } = await supabase.from(table).insert({ [column]: threadId, author_id: meId, body }).select('id, author_id, body, created_at').single();
    sendRef.current = false; setSending(false);
    if (err || !data) { setError('Your message was not sent. Check your connection and try again.'); return; }
    setText(''); add([data as Msg]);
  };

  return (
    <>
      <section aria-label={`Messages in ${label}`} aria-live="polite" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 22, display: 'grid', gap: 16, alignContent: 'start' }}>
        {msgs.length === 0 && <div className="mut" style={{ textAlign: 'center' }}>{live ? 'No messages yet. Say hello.' : 'No messages match.'}</div>}
        {msgs.map((m) => {
          const mine = m.author_id === meId, who = mine ? 'You' : names[m.author_id] ?? 'Colleague';
          return (
            <div key={m.id} className="msg" style={{ flexDirection: mine ? 'row-reverse' : 'row' }}>
              <span className="av">{initials(mine ? names[meId] ?? 'You' : who)}</span>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', minWidth: 0 }}>
                <div className="mut" style={{ fontSize: 12, margin: '0 6px 5px' }}>{who} &middot; {time(m.created_at)}</div>
                <div className="bub" style={mine ? { background: 'var(--ac)', color: 'var(--acink)' } : { background: 'var(--gh)', border: '1px solid var(--gb)' }}><Text body={m.body} /></div>
              </div>
            </div>);
        })}
        <div ref={end} />
      </section>
      {live && (
        <form onSubmit={send} style={{ display: 'flex', gap: 10, padding: '14px 18px', borderTop: '1px solid var(--gb)' }}>
          <label htmlFor="live-body" className="sr">Message</label>
          <input id="live-body" className="in" style={{ flex: 1 }} placeholder={`Message ${label}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} autoComplete="off" />
          <button className="pb pri" style={{ height: 46 }} type="submit" disabled={sending || !text.trim()}>{sending ? 'Sending…' : 'Send'}</button>
        </form>)}
      {error && <p role="alert" style={{ color: 'var(--no)', margin: '0 18px 12px' }}>{error}</p>}
    </>
  );
}
