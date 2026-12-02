'use client';
import { useState } from 'react';

const FRAMES: [string, string][] = [['Desktop', '100%'], ['Tablet', '640px'], ['Mobile', '340px']];

// Template page, left side: device preview with Open live preview, then the Overview and Reviews tabs.
export default function ItemView({ demo, overview }: { demo: string | null; overview: React.ReactNode }) {
  const [dev, setDev] = useState(0), [tab, setTab] = useState(0);
  return (
    <div className="cpg">
      <div style={{ display: 'flex', gap: 8, margin: '32px 0 14px', flexWrap: 'wrap' }}>
        {FRAMES.map(([l], i) => <button key={l} className={`pill${dev === i ? ' on' : ''}`} onClick={() => setDev(i)}>{l}</button>)}
        <div style={{ flex: 1 }} />
        {demo && <a className="pb" style={{ height: 36 }} href={demo} target="_blank" rel="noopener noreferrer">Open live preview</a>}
      </div>
      <div style={{ border: '1px solid var(--bd)', borderRadius: 16, background: 'var(--bg2)', padding: '28px 20px', display: 'grid', placeItems: 'start center', minHeight: 480 }} aria-label="Preview drawing">
        <div style={{ width: FRAMES[dev][1], maxWidth: '100%', transition: 'width .5s cubic-bezier(.2,.7,.2,1)', border: '1px solid var(--bd2)', borderRadius: 12, background: 'var(--bg)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 6, padding: '10px 14px', borderBottom: '1px solid var(--bd)' }}>{[0, 1, 2].map((n) => <i key={n} className="dot" style={{ background: 'var(--bd2)' }} />)}</div>
          <div style={{ padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><i style={{ height: 10, width: 70, background: 'var(--bd2)', borderRadius: 4 }} /><i style={{ height: 10, width: 140, background: 'var(--bd)', borderRadius: 4 }} /></div>
            <i style={{ height: 190, background: 'var(--ac)', opacity: .9, borderRadius: 12 }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>{[0, 1, 2].map((n) => <i key={n} style={{ height: 80, background: 'var(--bd)', borderRadius: 10 }} />)}</div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '44px 0 24px', borderBottom: '1px solid var(--bd)', paddingBottom: 16 }}>
        {['Overview', 'Reviews'].map((l, i) => <button key={l} className={`pill${tab === i ? ' on' : ''}`} onClick={() => setTab(i)}>{l}</button>)}
      </div>
      {tab === 0 ? overview : <div className="card" style={{ textAlign: 'center', padding: 56 }}><h3 style={{ fontSize: 22 }}>No reviews yet</h3><p className="mut" style={{ margin: '10px 0 0' }}>Reviews will appear here.</p></div>}
    </div>
  );
}
