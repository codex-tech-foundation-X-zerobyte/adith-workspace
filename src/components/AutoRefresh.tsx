'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Re-fetches the page data every few seconds while the tab is visible (simple
// stand-in for live updates). Never refreshes while the person is typing or
// has a field focused, and restores scroll afterwards, so an update can
// never wipe text or jump the page (Samuel, 21 Dec: "always refreshing").
export default function AutoRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable)) return;
      const y = window.scrollY;
      router.refresh();
      requestAnimationFrame(() => { if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); });
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
