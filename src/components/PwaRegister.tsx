'use client';
import { useEffect } from 'react';

// Registers the offline shell service worker (production only).
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    // Revive the cookie session on return from background (see sessionRevive).
    void Promise.all([import('../lib/supabase/browser'), import('../lib/sessionRevive')])
      .then(([{ browserClient }, { installSessionRevive }]) => installSessionRevive(browserClient()))
      .catch(() => {});
  }, []);
  return null;
}
