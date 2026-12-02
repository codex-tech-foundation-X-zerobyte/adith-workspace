'use client';
import { useActionState } from 'react';
import { createKey } from './actions';

// Shows the new key once, with a ready-to-paste snippet.
export default function NewKeyForm({ projects }: { projects: { id: string; name: string; company: string }[] }) {
  const [state, action, pending] = useActionState(createKey, {});
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://YOUR-PROJECT.supabase.co'}/functions/v1/monitor-ingest`;
  return (
    <form action={action} style={{ display: 'grid', gap: 10 }}>
      <label className="mono mut" htmlFor="kp">Project</label>
      <select id="kp" name="project" required>{projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.company}</option>)}</select>
      <button className="pb pri" type="submit" disabled={pending || projects.length === 0}>Create a key</button>
      {state.error && <p role="alert" style={{ color: 'var(--no)', margin: 0, fontSize: 13 }}>{state.error}</p>}
      {state.key && (
        <div role="status" style={{ padding: 14, borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 13 }}>Copy this key now. It is shown only once.</div>
          <code style={{ wordBreak: 'break-all', fontSize: 13 }}>{state.key}</code>
          <pre className="mut" style={{ margin: 0, fontSize: 11, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{`fetch("${url}", { method: "POST", headers: { "x-monitor-key": "${state.key}", "content-type": "application/json" }, body: JSON.stringify({ events: [{ type: "heartbeat", latency_ms: 120 }] }) })`}</pre>
        </div>)}
    </form>
  );
}
