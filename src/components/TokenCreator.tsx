'use client';
import { useActionState, useState } from 'react';
import { createToken, type CreateState } from '@/app/account/ai/actions';

export default function TokenCreator({ companies }: { companies: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<CreateState, FormData>(createToken, null);
  const [copied, setCopied] = useState('');
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const copy = async (label: string, value: string) => { try { await navigator.clipboard.writeText(value); setCopied(label); setTimeout(() => setCopied(''), 2000); } catch { /* the text is selectable, so people can copy by hand */ } };
  const cmd = state?.token ? `claude mcp add --transport http adith ${origin}/api/mcp --header "Authorization: Bearer ${state.token}"` : '';
  const json = state?.token ? JSON.stringify({ mcpServers: { adith: { type: 'http', url: `${origin}/api/mcp`, headers: { Authorization: `Bearer ${state.token}` } } } }, null, 2) : '';
  return (
    <>
      {state?.token && (
        <div className="card" role="status" style={{ marginBottom: 24, borderColor: 'var(--ac)' }}>
          <strong style={{ fontWeight: 500 }}>Your new token: copy it now</strong>
          <p className="mut" style={{ margin: '6px 0 12px' }}>This is the only time it is shown. If you lose it, revoke it and make another.</p>
          <code style={{ display: 'block', padding: 12, borderRadius: 12, background: 'var(--bg2)', overflowWrap: 'anywhere', userSelect: 'all' }}>{state.token}</code>
          <p style={{ margin: '12px 0 0' }}><button type="button" className="btn pri" onClick={() => copy('token', state.token!)}>{copied === 'token' ? 'Copied' : 'Copy token'}</button></p>
          <h3 style={{ fontSize: 16, margin: '22px 0 6px' }}>Connect it</h3>
          <p className="mut" style={{ margin: '0 0 8px', fontSize: 14 }}>For Claude Code, paste this in a terminal:</p>
          <code style={{ display: 'block', padding: 12, borderRadius: 12, background: 'var(--bg2)', overflowWrap: 'anywhere', fontSize: 13, userSelect: 'all' }}>{cmd}</code>
          <p style={{ margin: '8px 0 0' }}><button type="button" className="btn" onClick={() => copy('cmd', cmd)}>{copied === 'cmd' ? 'Copied' : 'Copy command'}</button></p>
          <p className="mut" style={{ margin: '16px 0 8px', fontSize: 14 }}>For other tools that accept a remote server with a header (Cursor, VS Code and similar), use this setting:</p>
          <pre style={{ margin: 0, padding: 12, borderRadius: 12, background: 'var(--bg2)', overflowX: 'auto', fontSize: 13 }}><code>{json}</code></pre>
          <p style={{ margin: '8px 0 0' }}><button type="button" className="btn" onClick={() => copy('json', json)}>{copied === 'json' ? 'Copied' : 'Copy setting'}</button></p>
        </div>)}
      <form action={action} className="card" style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, margin: '0 0 14px' }}>New token</h2>
        {state?.error && <p role="alert" style={{ color: 'var(--no)' }}>{state.error}</p>}
        <label htmlFor="name" className="mut" style={{ fontSize: 13 }}>Name</label>
        <input id="name" name="name" required minLength={2} maxLength={60} placeholder="My laptop assistant" />
        <div className="row2" style={{ marginBottom: 16 }}>
          <div><label htmlFor="scope" className="mut" style={{ fontSize: 13 }}>What it may do</label>
            <select id="scope" name="scope" defaultValue="read" style={{ width: '100%' }}><option value="read">Read only</option><option value="read_write">Read, add tasks and update task status</option></select></div>
          <div><label htmlFor="company" className="mut" style={{ fontSize: 13 }}>Which companies</label>
            <select id="company" name="company" defaultValue="" style={{ width: '100%' }}><option value="">All I can see</option>{companies.map((c) => <option key={c.id} value={c.id}>Only {c.name}</option>)}</select></div>
          <div><label htmlFor="days" className="mut" style={{ fontSize: 13 }}>Valid for</label>
            <select id="days" name="days" defaultValue="90" style={{ width: '100%' }}><option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option></select></div>
        </div>
        <button className="btn pri" type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create token'}</button>
      </form>
    </>
  );
}
