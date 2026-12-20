'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

// Read a document inside the workspace, centre screen, without downloading.
// The file itself comes from the signed inline route; this only frames it.
export default function DocumentReader({ title, mime, viewHref, downloadHref }: { title: string; mime: string; viewHref: string; downloadHref: string }) {
  const [open, setOpen] = useState(false);
  const readable = mime.includes('pdf') || mime.startsWith('image/') || mime.startsWith('text/');
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open ]);
  return (
    <>
      <button type="button" className="pb pri" style={{ flex: 1 }} onClick={() => setOpen(true)} aria-haspopup="dialog">Read here</button>
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label={`Reading ${title}`} onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(2,3,5,.72)', backdropFilter: 'blur(6px)', display: 'grid', placeItems: 'center', padding: 12 }}>
          <div className="gl" onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(980px,100%)', height: 'min(92dvh,1100px)', display: 'flex', flexDirection: 'column', borderRadius: 22, overflow: 'hidden', background: 'var(--bg)' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--gb)' }}>
              <h2 style={{ flex: 1, minWidth: 0, fontSize: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h2>
              <a className="pb" href={downloadHref} style={{ flex: 'none', height: 38 }}>Download</a>
              <button type="button" className="pb" autoFocus onClick={() => setOpen(false)} aria-label="Close reader" style={{ flex: 'none', height: 38 }}>← Back</button>
            </div>
            {readable
              ? <iframe title={title} src={viewHref} style={{ flex: 1, width: '100%', border: 0, background: '#fff' }} />
              : <div style={{ padding: 28, display: 'grid', gap: 14, placeItems: 'start' }}>
                  <p className="mut" style={{ lineHeight: 1.6 }}>This file type cannot be read inside the workspace yet. Download it to open it in its own app.</p>
                  <a className="pb pri" href={downloadHref}>Download file</a>
                </div>}
          </div>
        </div>, document.body)}
    </>
  );
}
