'use client';
import { useEffect, useState } from 'react';
import { RichText } from '@/components/Markdown';
import { createPortal } from 'react-dom';

// Click a title to read the full record in an overlay. Close with the button,
// the backdrop, or Escape; focus returns to the title.
export default function ReadingModal({ title, meta, body, status, label = 'Read decision', compact = false }: { title: string; meta: string; body: string; status?: string; label?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open ]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        style={{ background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer', flex: 1, minWidth: 0 }}>
        <h3 style={{ fontSize: compact ? 16 : 20, overflowWrap: 'anywhere', margin: 0 }}>{title}</h3>
        <span className="chip" style={{ fontSize: 12, marginTop: 6 }}>{label}</span>
      </button>
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label={title} onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,3,5,.66)', backdropFilter: 'blur(6px)', display: 'grid', placeItems: 'center', padding: 16 }}>
          <article className="gl" onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(760px,100%)', maxHeight: 'min(86dvh,900px)', overflowY: 'auto', overscrollBehavior: 'contain', padding: '26px clamp(20px,4vw,40px)', borderRadius: 24, background: 'var(--bg)' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 style={{ fontSize: 'clamp(24px,4vw,34px)', lineHeight: 1.15, overflowWrap: 'anywhere' }}>{title}</h2>
                <p className="mut" style={{ fontSize: 13, margin: '10px 0 0' }}>{meta}</p>
              </div>
              {status && <span className="chip" style={{ flex: 'none' }}>{status}</span>}
              <button type="button" className="pb" autoFocus onClick={() => setOpen(false)} aria-label="Close reading view" style={{ flex: 'none', height: 40, padding: '0 16px' }}>← Back</button>
            </div>
            <div style={{ lineHeight: 1.75, fontSize: 16, marginTop: 22 }}><RichText text={body} /></div>
          </article>
        </div>, document.body)}
    </>
  );
}
