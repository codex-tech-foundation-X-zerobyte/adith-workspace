'use client';
import { useState } from 'react';
import Link from 'next/link';

export type Cat = { name: string; items: { q: string; a: string }[] };

// FAQ board: category pills and one open answer at a time.
export default function FaqBoard({ cats }: { cats: Cat[] }) {
  const [c, setC] = useState(0), [o, setO] = useState(0);
  return (
    <div className="cpg">
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingBottom: 30 }}>{cats.map((x, i) => <button key={x.name} className={`pill${c === i ? ' on' : ''}`} onClick={() => { setC(i); setO(0); }}>{x.name}</button>)}</div>
      <div style={{ maxWidth: 860 }}>
        {cats[c].items.map((it, i) => (
          <div key={it.q} style={{ borderTop: '1px solid var(--bd)' }}>
            <button onClick={() => setO(o === i ? -1 : i)} aria-expanded={o === i} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '24px 4px', background: 'transparent', border: 0, color: 'var(--ink)', font: 'inherit', fontSize: 20, letterSpacing: '-.02em', textAlign: 'left', cursor: 'pointer' }}>
              <span>{it.q}</span><span style={{ color: 'var(--ac)', fontSize: 26, transition: 'transform .3s', transform: o === i ? 'rotate(45deg)' : 'none' }}>+</span>
            </button>
            <div style={{ maxHeight: o === i ? 260 : 0, overflow: 'hidden', transition: 'max-height .35s ease' }}><p className="mut" style={{ fontSize: 16, lineHeight: 1.7, margin: '0 4px 26px', maxWidth: 720 }}>{it.a}</p></div>
          </div>))}
        <div style={{ borderTop: '1px solid var(--bd)' }} />
      </div>
      <div className="card rv" style={{ textAlign: 'center', padding: '56px 24px', margin: '64px 0 96px', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(28px,3.6vw,40px)' }}>Still have a question?</h2><p className="mut" style={{ fontSize: 17, margin: '12px 0 26px' }}>Our team will get back to you.</p><Link className="pb pri" style={{ height: 46, padding: '0 26px' }} href="/contact">Contact us</Link>
      </div>
    </div>
  );
}
