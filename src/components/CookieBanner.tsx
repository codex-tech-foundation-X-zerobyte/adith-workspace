'use client';
import { useEffect, useState } from 'react';

export default function CookieBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(!localStorage.getItem('cookies')); } catch { setShow(true); } }, []);
  const choose = (v: string) => { try { localStorage.setItem('cookies', v); } catch { /* ignore */ } setShow(false); };
  if (!show) return null;
  return (
    <div className="cookie" role="dialog" aria-label="Cookie choices">
      <p className="cookie-text"><strong>We use cookies.</strong> <span className="mut">Essential ones keep the site working; optional ones help us improve it.</span></p>
      <div className="cookie-actions">
        <button className="btn pri cookie-btn" onClick={() => choose('all')}>Accept all</button>
        <button className="btn cookie-btn" onClick={() => choose('essential')}>Essential only</button>
        <button className="cookie-x" aria-label="Dismiss cookie notice" onClick={() => choose('essential')}>×</button>
      </div>
    </div>
  );
}
