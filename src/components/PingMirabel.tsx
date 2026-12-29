'use client';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { meetingLive } from '@/lib/meetingLiveClient';

// Ping Mirabel: asks Mirabel to summarise this meeting. The ping is a queue
// row; Mirabel acknowledges it through MCP and that confirmation shows here
// live — pending, received, summarizing, done — so the room can see she got
// it. She never joins the call and never speaks; the room also drops a
// silent "Mirabel" line into the meeting chat on each change (onStatus).
export type PingInfo = { id: string; mode: string; status: string; requested_name: string; created_at: string };

export const pingLabel = (p: PingInfo | null): string => {
  if (!p) return '';
  switch (p.status) {
    case 'pending': return `Ping sent by ${p.requested_name} — waiting for Mirabel to receive it…`;
    case 'received': return 'Mirabel received your ping.';
    case 'summarizing': return 'Mirabel is summarizing this meeting…';
    case 'done': return 'Mirabel finished the summary — it is saved in the meeting minutes.';
    default: return '';
  }
};

const PingMirabel = memo(function PingMirabel({ code, meetingId, host, compact, onStatus }: {
  code?: string; meetingId?: string; host?: boolean; compact?: boolean;
  onStatus?: (ping: PingInfo | null, chatSaving: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [ping, setPing] = useState<PingInfo | null>(null);
  const [chatSaving, setChatSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const statusRef = useRef(onStatus); statusRef.current = onStatus;
  const lastKey = useRef('');

  const apply = useCallback((p: PingInfo | null, saving: boolean) => {
    setPing(p); setChatSaving(saving);
    const key = `${p?.id ?? ''}:${p?.status ?? ''}:${saving}`;
    if (key !== lastKey.current) { lastKey.current = key; statusRef.current?.(p, saving); }
  }, []);

  const poll = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    const r = await meetingLive(meetingId
      ? { op: 'detail-ping-state', id: meetingId }
      : { op: 'ping-state', code });
    if (r.ok) apply((r.ping ?? null) as PingInfo | null, !!r.chatSaving);
  }, [code, meetingId, apply]);

  useEffect(() => {
    void poll();
    const t = setInterval(() => void poll(), 5000);
    return () => clearInterval(t);
  }, [poll]);

  const send = async (mode: 'now' | 'end') => {
    if (busy) return;
    setBusy(true); setMsg('');
    const r = await meetingLive(meetingId
      ? { op: 'detail-ping', id: meetingId, mode }
      : { op: 'ping', code, mode });
    setBusy(false);
    if (r.ok && r.ping) { apply(r.ping as PingInfo, !!r.chatSaving); setOpen(false); }
    else setMsg(r.error ?? 'The ping was not sent. Try again.');
  };

  const toggleSaving = async () => {
    if (busy) return;
    setBusy(true); setMsg('');
    const r = await meetingLive({ op: 'chat-saving', code, on: !chatSaving });
    setBusy(false);
    if (r.ok) apply(ping, !!r.chatSaving);
    else setMsg(r.error ?? 'That was not saved.');
  };

  const active = ping && ping.status !== 'done';
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="pb" aria-expanded={open}
          style={{ height: compact ? 36 : 38, ...(active ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : {}) }}
          onClick={() => { setOpen(!open); setMsg(''); }}>
          Ping Mirabel
        </button>
        {host && code && (
          <button type="button" className="pb" aria-pressed={chatSaving} disabled={busy}
            style={{ height: compact ? 36 : 38, ...(chatSaving ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : {}) }}
            onClick={() => void toggleSaving()}>
            {chatSaving ? 'Chat saving on' : 'Save chat for summary'}
          </button>)}
      </div>
      {chatSaving && (
        <p role="status" style={{ margin: 0, fontSize: 13, color: 'var(--warn)' }}>
          Chat saving is ON — meeting chat is being saved with names and times for Mirabel&apos;s summary.
        </p>)}
      {ping && (
        <p role="status" aria-live="polite" style={{
          margin: 0, fontSize: 13.5, padding: '9px 12px', borderRadius: 12,
          border: '1px solid var(--ac)', color: 'var(--ac)', background: 'var(--gh)',
        }}>
          {pingLabel(ping)}
        </p>)}
      {open && (
        <div role="dialog" aria-label="Ping Mirabel to summarise this meeting"
          style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 14, border: '1px solid var(--mtg-bd, var(--bd))', background: 'var(--gh)' }}>
          <b style={{ fontWeight: 500 }}>Summarise this meeting?</b>
          <p className="mut" style={{ margin: 0, fontSize: 13.5 }}>
            Mirabel will read the minutes, decisions, action items{chatSaving ? ' and the saved chat (who typed what)' : ''},
            then write the summary back into this meeting. You will see here when she receives the ping
            and while she is summarizing. She does not join the call.
            {!chatSaving && ' Chat is not being saved right now — the host can turn on “Save chat for summary”.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="pb pri" style={{ height: 38 }} disabled={busy}
              onClick={() => void send('now')}>{busy ? 'Sending…' : 'Summarise now'}</button>
            <button type="button" className="pb" style={{ height: 38 }} disabled={busy}
              onClick={() => void send('end')}>Summarise at end</button>
            <button type="button" className="pb" style={{ height: 38 }} disabled={busy}
              onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {msg && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--no)' }}>{msg}</p>}
        </div>)}
      {!open && msg && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--no)' }}>{msg}</p>}
    </div>);
});

export default PingMirabel;
