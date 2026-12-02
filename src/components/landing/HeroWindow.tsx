'use client';
import { useState } from 'react';

const CO = [
  { slug: 'sephry-tech', name: 'Sephry Tech Corp', c: '#6D9BFF', rows: [['Client portal', 'In progress', 'AB', 72], ['Mobile app', 'Planning', 'KT', 18], ['Security review', 'In progress', 'MO', 55], ['Data migration', 'Done', 'AB', 100]] },
  { slug: 'sterling-technologies', name: 'Sterling Technologies', c: '#3DD6C3', rows: [['Platform upgrade', 'In progress', 'KT', 64], ['Partner API', 'In progress', 'AB', 41], ['Billing rework', 'Planning', 'MO', 10], ['Audit prep', 'Done', 'KT', 100]] },
  { slug: 'rizzbase', name: 'Rizzbase', c: '#A78BFA', rows: [['Brand refresh', 'In progress', 'MO', 80], ['Storefront', 'In progress', 'AB', 37], ['Onboarding flow', 'Planning', 'KT', 22], ['Analytics', 'Done', 'MO', 100]] },
] as const;
const MODS = ['Departments', 'Projects', 'Chat', 'Documents', 'Meetings', 'Approvals', 'Audit log', 'Access control', 'Live studio', 'Marketplace', 'Blog', 'Client portal'];

// The product preview from the landing design: pick a company and its sample projects appear. Everything here is sample data and says so.
export default function HeroWindow() {
  const [i, setI] = useState(0);
  const co = CO[i];
  return (
    <>
      <div className="win" aria-label="Product preview with sample data">
        <div className="chrome"><i className="dot" style={{ background: 'var(--bd2)' }} /><i className="dot" style={{ background: 'var(--bd2)' }} /><i className="dot" style={{ background: 'var(--bd2)' }} /><span className="mono">workspace.adith / {co.slug}</span></div>
        <div className="body">
          <div className="rail">
            <div className="mono">Companies</div>
            {CO.map((c, n) => <button key={c.slug} className={`tab${n === i ? ' on' : ''}`} onClick={() => setI(n)} aria-pressed={n === i}><i className="dot" style={{ background: c.c }} />{c.name}</button>)}
            <div className="mono" style={{ marginTop: 14 }}>Workspace</div>
            {['Dashboard', 'Projects', 'Chat', 'Documents', 'Meetings', 'Approvals'].map((n) => <div key={n} className="nav2">{n}</div>)}
          </div>
          <div className="pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}><span style={{ fontSize: 17 }}>{co.name} <span className="mut">/ Projects</span></span><span className="chip">Sample data</span></div>
            <div className="tr mono"><span>Project</span><span>Status</span><span className="hm">Owner</span><span className="hm">Progress</span></div>
            {co.rows.map(([n, s, o, p]) => (
              <div key={n} className="tr"><span>{n}</span><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><i className="dot" style={{ background: s === 'Done' ? 'var(--ac)' : s === 'Planning' ? 'var(--bd2)' : co.c }} />{s}</span><span className="av hm">{o}</span><div className="pg hm"><i style={{ width: `${p}%` }} /></div></div>))}
          </div>
        </div>
        <div className="toast"><span className="dot" style={{ background: 'var(--ac)' }} />Access request approved</div>
      </div>
      <div className="mqw mono" aria-hidden="true"><div className="mq">{[...MODS, ...MODS].map((m, n) => <span key={n}>{m}</span>)}</div></div>
    </>
  );
}
