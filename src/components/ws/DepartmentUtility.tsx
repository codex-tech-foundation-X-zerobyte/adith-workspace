'use client';
import { useState } from 'react';
import { analyzeHeaders, inspectDns } from '@/app/department-tool-actions';

// Working utilities behind the specialist department tools (Codex builtins
// adapted). Everything except header analysis and DNS runs locally in the
// browser; secrets and tokens never leave the device.
const box = { display: 'grid', gap: 12 } as const;
const out = { whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 13, lineHeight: 1.6,
  background: 'var(--tx)', border: '1px solid var(--gb)', borderRadius: 14, padding: 16, margin: 0, minWidth: 0 } as const;

function Shell({ children, result }: { children: React.ReactNode; result: string }) {
  return <div className="gl cd stg" style={box}>{children}
    {result && <pre style={out} aria-live="polite">{result}</pre>}</div>;
}
const b64url = (s: string) => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return decodeURIComponent(atob(t + '='.repeat((4 - t.length % 4) % 4))
    .split('').map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
};

export default function DepartmentUtility({ utility }: { utility: string }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string> | string) => {
    setBusy(true);
    try { setResult(await fn()); } catch (e) { setResult(e instanceof Error ? e.message : 'That did not work.'); }
    setBusy(false);
  };

  if (utility === 'api' || utility === 'http') return (
    <Shell result={result}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {utility === 'api' && <select value={b || 'GET'} onChange={(e) => setB(e.target.value)} aria-label="Method" style={{ width: 120 }}>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m}>{m}</option>)}</select>}
        <input value={a} onChange={(e) => setA(e.target.value)} placeholder="https://api.example.com/endpoint"
          aria-label="URL" style={{ flex: '1 1 240px', minWidth: 0 }} />
        <button className="pb pri" disabled={busy} onClick={() => run(async () => {
          const t0 = performance.now();
          const res = await fetch(a.trim(), { method: utility === 'api' ? (b || 'GET') : 'GET' });
          const text = await res.text();
          const headers = [...res.headers.entries()].map(([k, v]) => `${k}: ${v}`).join('\n');
          let body = text.slice(0, 6000);
          try { body = JSON.stringify(JSON.parse(text), null, 2).slice(0, 6000); } catch { /* plain text */ }
          return `HTTP ${res.status} ${res.statusText} · ${Math.round(performance.now() - t0)}ms\n\n${headers}\n\n${body}`;
        })}>{busy ? 'Sending…' : utility === 'api' ? 'Send request' : 'Inspect'}</button>
      </div>
      <p className="mut" style={{ fontSize: 13, margin: 0 }}>Runs from your browser, so the target must allow cross-origin requests (CORS). A failed fetch usually means CORS, not that the API is down.</p>
    </Shell>);

  if (utility === 'json') return (
    <Shell result={result}>
      <textarea value={a} onChange={(e) => setA(e.target.value)} rows={8} placeholder='{"paste":"JSON here"}' aria-label="JSON" />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="pb pri" onClick={() => run(() => JSON.stringify(JSON.parse(a), null, 2))}>Format</button>
        <button className="pb" onClick={() => run(() => JSON.stringify(JSON.parse(a)))}>Minify</button>
        <button className="pb" onClick={() => run(() => { const v = JSON.parse(a); return `Valid JSON. Top level: ${Array.isArray(v) ? `array of ${v.length}` : typeof v}.`; })}>Validate</button>
      </div>
    </Shell>);

  if (utility === 'jwt') return (
    <Shell result={result}>
      <textarea value={a} onChange={(e) => setA(e.target.value)} rows={4} placeholder="Paste a JWT (decoded locally, never sent anywhere)" aria-label="JWT" />
      <button className="pb pri" style={{ justifySelf: 'start' }} onClick={() => run(() => {
        const parts = a.trim().split('.');
        if (parts.length !== 3) throw new Error('A JWT has three parts separated by dots.');
        const head = JSON.parse(b64url(parts[0])); const pay = JSON.parse(b64url(parts[1]));
        const when = (t?: number) => t ? new Date(t * 1000).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' }) : '—';
        return `Header\n${JSON.stringify(head, null, 2)}\n\nPayload\n${JSON.stringify(pay, null, 2)}\n\nIssued: ${when(pay.iat)}\nExpires: ${when(pay.exp)}${pay.exp && pay.exp * 1000 < Date.now() ? '  (EXPIRED)' : ''}\n\nSignature is not verified here — decoding is not trusting.`;
      })}>Decode</button>
    </Shell>);

  if (utility === 'hash') return (
    <Shell result={result}>
      <textarea value={a} onChange={(e) => setA(e.target.value)} rows={3} placeholder="Text to hash" aria-label="Text" />
      <input value={b} onChange={(e) => setB(e.target.value)} placeholder="HMAC secret (optional, stays on this device)" aria-label="HMAC secret" />
      <button className="pb pri" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => run(async () => {
        const enc = new TextEncoder();
        const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
        const lines = [`SHA-256: ${hex(await crypto.subtle.digest('SHA-256', enc.encode(a)))}`,
          `SHA-512: ${hex(await crypto.subtle.digest('SHA-512', enc.encode(a)))}`];
        if (b) {
          const key = await crypto.subtle.importKey('raw', enc.encode(b), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
          lines.push(`HMAC-SHA-256: ${hex(await crypto.subtle.sign('HMAC', key, enc.encode(a)))}`);
        }
        return lines.join('\n');
      })}>Hash</button>
    </Shell>);

  if (utility === 'encode') return (
    <Shell result={result}>
      <textarea value={a} onChange={(e) => setA(e.target.value)} rows={4} placeholder="Text to encode or decode" aria-label="Text" />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="pb pri" onClick={() => run(() => btoa(unescape(encodeURIComponent(a))))}>Base64 encode</button>
        <button className="pb" onClick={() => run(() => decodeURIComponent(escape(atob(a.trim()))))}>Base64 decode</button>
        <button className="pb" onClick={() => run(() => encodeURIComponent(a))}>URL encode</button>
        <button className="pb" onClick={() => run(() => decodeURIComponent(a.trim()))}>URL decode</button>
      </div>
    </Shell>);

  if (utility === 'url' || utility === 'utm') return (
    <Shell result={result}>
      <input value={a} onChange={(e) => setA(e.target.value)} placeholder="https://example.com/page?utm_source=instagram" aria-label="URL" />
      {utility === 'utm' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(170px,100%),1fr))', gap: 10 }}>
        <input id="utm-source" placeholder="utm_source (instagram)" aria-label="Source" />
        <input id="utm-medium" placeholder="utm_medium (social)" aria-label="Medium" />
        <input id="utm-campaign" placeholder="utm_campaign (launch)" aria-label="Campaign" />
      </div>}
      <button className="pb pri" style={{ justifySelf: 'start' }} onClick={() => run(() => {
        const u = new URL(a.trim());
        if (utility === 'utm') {
          const get = (id: string) => (document.getElementById(id) as HTMLInputElement)?.value.trim();
          for (const k of ['source', 'medium', 'campaign']) { const v = get(`utm-${k}`); if (v) u.searchParams.set(`utm_${k}`, v); }
          return u.href;
        }
        const params = [...u.searchParams.entries()].map(([k, v]) => `  ${k} = ${v}`).join('\n') || '  (none)';
        return `Protocol: ${u.protocol}\nHost: ${u.hostname}\nPort: ${u.port || '(default)'}\nPath: ${u.pathname}\nParameters:\n${params}\nFragment: ${u.hash || '(none)'}`;
      })}>{utility === 'utm' ? 'Build tracked link' : 'Parse URL'}</button>
    </Shell>);

  if (utility === 'secret' || utility === 'uuid') return (
    <Shell result={result}>
      <button className="pb pri" style={{ justifySelf: 'start' }} onClick={() => run(() => {
        if (utility === 'uuid') return Array.from({ length: 5 }, () => crypto.randomUUID()).join('\n');
        const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
        const hex = [...bytes].map((x) => x.toString(16).padStart(2, '0')).join('');
        const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        return `Hex (64 chars):\n${hex}\n\nBase64url (43 chars):\n${b64}\n\nGenerated on this device. Store it in the secret store, never in chat or git.`;
      })}>{utility === 'uuid' ? 'Generate 5 UUIDs' : 'Generate secret'}</button>
    </Shell>);

  if (utility === 'cron') return (
    <Shell result={result}>
      <input value={a} onChange={(e) => setA(e.target.value)} placeholder="*/5 * * * *  (minute hour day month weekday)" aria-label="Cron expression" />
      <button className="pb pri" style={{ justifySelf: 'start' }} onClick={() => run(() => {
        const p = a.trim().split(/\s+/);
        if (p.length !== 5) throw new Error('A cron expression has 5 fields: minute hour day-of-month month day-of-week.');
        const [min, hour, dom, mon, dow] = p;
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const when = min.startsWith('*/') ? `Every ${min.slice(2)} minutes`
          : hour === '*' ? `At minute ${min} of every hour`
          : `At ${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
        const day = dow !== '*' ? ` on ${dow.split(',').map((d) => days[Number(d) % 7] ?? d).join(', ')}`
          : dom !== '*' ? ` on day ${dom} of the month` : ' every day';
        const month = mon !== '*' ? ` in month ${mon}` : '';
        return `${when}${day}${month}.\n\nFields: minute=${min}  hour=${hour}  day=${dom}  month=${mon}  weekday=${dow}`;
      })}>Explain</button>
    </Shell>);

  if (utility === 'color') return (
    <Shell result={result}>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Text
          <input type="color" value={a || '#111827'} onChange={(e) => setA(e.target.value)} aria-label="Text colour" style={{ width: 56, height: 40, padding: 2 }} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Background
          <input type="color" value={b || '#ffffff'} onChange={(e) => setB(e.target.value)} aria-label="Background colour" style={{ width: 56, height: 40, padding: 2 }} /></label>
        <button className="pb pri" onClick={() => run(() => {
          const lum = (hex: string) => {
            const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
              .map((v) => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          };
          const [l1, l2] = [lum(a || '#111827'), lum(b || '#ffffff')].sort((x, y) => y - x);
          const ratio = (l1 + 0.05) / (l2 + 0.05);
          return `Contrast ratio: ${ratio.toFixed(2)} : 1\nAA normal text (4.5): ${ratio >= 4.5 ? 'PASS' : 'FAIL'}\nAA large text (3.0): ${ratio >= 3 ? 'PASS' : 'FAIL'}\nAAA normal text (7.0): ${ratio >= 7 ? 'PASS' : 'FAIL'}`;
        })}>Check contrast</button>
      </div>
      <div style={{ background: b || '#ffffff', color: a || '#111827', borderRadius: 14, padding: 18, border: '1px solid var(--gb)' }}>
        The quick brown fox jumps over the lazy dog. 0123456789
      </div>
    </Shell>);

  if (utility === 'diff') return (
    <Shell result={result}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))', gap: 12 }}>
        <textarea value={a} onChange={(e) => setA(e.target.value)} rows={8} placeholder="Original text" aria-label="Original" />
        <textarea value={b} onChange={(e) => setB(e.target.value)} rows={8} placeholder="New text" aria-label="New" />
      </div>
      <button className="pb pri" style={{ justifySelf: 'start' }} onClick={() => run(() => {
        const A = a.split('\n'), B = b.split('\n');
        const setA = new Map<string, number>(); A.forEach((l) => setA.set(l, (setA.get(l) ?? 0) + 1));
        const added = B.filter((l) => { const n = setA.get(l) ?? 0; if (n) { setA.set(l, n - 1); return false; } return true; });
        const setB = new Map<string, number>(); B.forEach((l) => setB.set(l, (setB.get(l) ?? 0) + 1));
        const removed = A.filter((l) => { const n = setB.get(l) ?? 0; if (n) { setB.set(l, n - 1); return false; } return true; });
        if (!added.length && !removed.length) return 'No line differences.';
        return [...removed.map((l) => `- ${l}`), ...added.map((l) => `+ ${l}`)].join('\n');
      })}>Compare</button>
    </Shell>);

  if (utility === 'headers' || utility === 'dns') return (
    <Shell result={result}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input value={a} onChange={(e) => setA(e.target.value)}
          placeholder={utility === 'headers' ? 'https://zerobytebusiness.com.ng' : 'zerobytebusiness.com.ng'}
          aria-label={utility === 'headers' ? 'URL' : 'Domain'} style={{ flex: '1 1 240px', minWidth: 0 }} />
        <button className="pb pri" disabled={busy} onClick={() => run(async () => {
          const r = utility === 'headers' ? await analyzeHeaders(a) : await inspectDns(a);
          return r.text;
        })}>{busy ? 'Checking…' : utility === 'headers' ? 'Analyse headers' : 'Look up DNS'}</button>
      </div>
      <p className="mut" style={{ fontSize: 13, margin: 0 }}>Runs on the server against public targets only. Authorised use: check systems ADITH owns or is permitted to test.</p>
    </Shell>);

  if (utility === 'logs') return (
    <Shell result={result}>
      <textarea value={a} onChange={(e) => setA(e.target.value)} rows={8} placeholder="Paste log lines here (analysed locally)" aria-label="Logs" />
      <button className="pb pri" style={{ justifySelf: 'start' }} onClick={() => run(() => {
        const lines = a.split('\n').filter(Boolean);
        const count = (re: RegExp) => lines.filter((l) => re.test(l)).length;
        const ips = new Map<string, number>();
        for (const l of lines) for (const ip of l.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) ?? []) ips.set(ip, (ips.get(ip) ?? 0) + 1);
        const top = [...ips.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8)
          .map(([ip, n]) => `  ${ip} × ${n}`).join('\n') || '  (no IPs found)';
        const statuses = new Map<string, number>();
        for (const l of lines) { const m = l.match(/\b([1-5]\d\d)\b/); if (m) statuses.set(m[1], (statuses.get(m[1]) ?? 0) + 1); }
        return `Lines: ${lines.length}\nErrors (error/fatal/exception): ${count(/error|fatal|exception/i)}\nWarnings: ${count(/warn/i)}\nFailed auth (401/403/unauthorized): ${count(/\b(401|403)\b|unauthorized|forbidden/i)}\nServer errors (5xx): ${count(/\b5\d\d\b/)}\nStatus codes: ${[...statuses.entries()].sort().map(([k, v]) => `${k}×${v}`).join('  ') || '(none)'}\nTop IPs:\n${top}`;
      })}>Analyse logs</button>
    </Shell>);

  if (utility === 'statusref') {
    const codes: [string, string][] = [['200', 'OK — request succeeded'], ['201', 'Created'], ['204', 'No Content'],
      ['301', 'Moved Permanently'], ['302', 'Found (temporary redirect)'], ['304', 'Not Modified (cache)'],
      ['400', 'Bad Request — malformed input'], ['401', 'Unauthorized — sign in required'],
      ['403', 'Forbidden — signed in but not allowed'], ['404', 'Not Found'], ['405', 'Method Not Allowed'],
      ['409', 'Conflict'], ['422', 'Unprocessable Entity — validation failed'], ['429', 'Too Many Requests — rate limited'],
      ['500', 'Internal Server Error'], ['502', 'Bad Gateway — upstream failed'],
      ['503', 'Service Unavailable'], ['504', 'Gateway Timeout']];
    return <div className="gl cd stg" style={box}>
      {codes.map(([c, d]) => <div key={c} style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <b className="mono" style={{ minWidth: 44 }}>{c}</b><span className="mut">{d}</span></div>)}
    </div>;
  }

  return <div className="gl cd mut stg">This tool is not available.</div>;
}
