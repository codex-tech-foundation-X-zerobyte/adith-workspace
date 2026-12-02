'use client';
import { useEffect, useState } from 'react';

export default function CookieBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(!localStorage.getItem('cookies')); } catch { setShow(true); } }, []);
  const choose = (v: string) => { try { localStorage.setItem('cookies', v); } catch { /* ignore */ } setShow(false); };
  if (!show) return null;
  return (
    <div className="cookie" role="dialog" aria-label="Cookie choices">
      <strong>We use cookies</strong>
      <p className="mut" style={{ margin: '6px 0 14px' }}>Essential cookies keep the site working. Optional ones help us improve it.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="btn pri" onClick={() => choose('all')}>Accept all</button>
        <button className="btn" onClick={() => choose('essential')}>Essential only</button>
      </div>
    </div>
  );
}
