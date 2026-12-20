'use client';
import { useActionState, useState } from 'react';
import { createKey } from './actions';

// Shows the new key once, with a ready-to-paste snippet and a downloadable
// injection file Samuel can drop into the connected project by hand.
export default function NewKeyForm({ projects }: { projects: { id: string; name: string; company: string }[] }) {
  const [state, action, pending] = useActionState(createKey, {});
  const [copied, setCopied] = useState('');
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://YOUR-PROJECT.supabase.co'}/functions/v1/monitor-ingest`;
  const injection = state.key ? `// ADITH Super Monitor injection file.
// Add this file to your project and call the helpers below.
// Keep the key server-side only. Never ship it in browser code.
const ADITH_MONITOR_URL = "${url}";
const ADITH_MONITOR_KEY = "${state.key}";

async function adithSend(events) {
  try {
    await fetch(ADITH_MONITOR_URL, {
      method: "POST",
      headers: { "x-monitor-key": ADITH_MONITOR_KEY, "content-type": "application/json" },
      body: JSON.stringify({ events }),
    });
  } catch { /* monitoring must never break the product */ }
}

// Call on boot and every few minutes.
export const adithHeartbeat = (latency_ms) =>
  adithSend([{ type: "heartbeat", ...(latency_ms ? { latency_ms } : {}) }]);

// Call after a successful payment. Money is in kobo: naira x 100.
// Amounts and counts only: never customer names, emails or card details.
export const adithRevenue = (amountNaira, extra = {}) =>
  adithSend([{ type: "revenue", amount_kobo: Math.round(amountNaira * 100), id: extra.id, new_subscriber: !!extra.new_subscriber }]);

export const adithVisitor = (visits = 1, unique = 0) =>
  adithSend([{ type: "visitor", visits, unique }]);

export const adithSignup = (count = 1, paying = 0) =>
  adithSend([{ type: "signup", count, paying }]);

export const adithError = (message, fatal = false) =>
  adithSend([{ type: "error", message: String(message).slice(0, 500), fatal }]);
` : '';
  const copy = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 2000); } catch { /* clipboard blocked */ }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([injection], { type: 'text/javascript' }));
    a.download = 'adith-monitor.js';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <form action={action} style={{ display: 'grid', gap: 10 }}>
      <label className="mono mut" htmlFor="kp">Project</label>
      <select id="kp" name="project" required>{projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.company}</option>)}</select>
      <button className="pb pri" type="submit" disabled={pending || projects.length === 0}>Create API key</button>
      {state.error && <p role="alert" style={{ color: 'var(--no)', margin: 0, fontSize: 13 }}>{state.error}</p>}
      {state.key && (
        <div role="status" style={{ padding: 14, borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 13 }}>Copy this key now. It is shown only once.</div>
          <code style={{ wordBreak: 'break-all', fontSize: 13 }}>{state.key}</code>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="pb" onClick={() => copy('key', state.key!)}>{copied === 'key' ? 'Copied' : 'Copy key'}</button>
            <button type="button" className="pb pri" onClick={download}>Download injection file</button>
            <button type="button" className="pb" onClick={() => copy('file', injection)}>{copied === 'file' ? 'Copied' : 'Copy injection code'}</button>
          </div>
          <p className="mut" style={{ fontSize: 12, lineHeight: 1.6, margin: 0 }}>
            Add <code>adith-monitor.js</code> to the project, call <code>adithHeartbeat()</code> regularly and
            <code> adithRevenue(amountInNaira)</code> after each successful payment. Revenue then appears under Revenue tracking.
          </p>
          <pre className="mut" style={{ margin: 0, fontSize: 11, whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 220, overflowY: 'auto' }}>{injection}</pre>
        </div>)}
    </form>
  );
}
