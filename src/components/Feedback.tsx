'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

type Toast = { id: number; text: string; bad?: boolean };

// Tells people something is happening. A thin bar runs at the top while a page opens or an action is saving,
// the pressed button shows a spinner and cannot be pressed twice, and a short message says whether it worked.
export default function Feedback() {
  const path = usePathname();
  const [busy, setBusy] = useState(0), [toasts, setToasts] = useState<Toast[]>([]);
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [navigating, setNavigating] = useState(false);

  // A page finished opening: the path changed.
  useEffect(() => { setNavigating(false); if (navTimer.current) clearTimeout(navTimer.current); }, [path]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search) || u.hash && u.pathname === location.pathname) return;
      setNavigating(true);
      if (navTimer.current) clearTimeout(navTimer.current);
      navTimer.current = setTimeout(() => setNavigating(false), 10000); // never leave the bar running
    };
    let last: HTMLElement | null = null;
    const onSubmit = (e: Event) => {
      const f = e.target as HTMLFormElement, s = (e as SubmitEvent).submitter as HTMLElement | null;
      last = s ?? (f.querySelector('button[type=submit],button:not([type])') as HTMLElement | null);
    };
    const push = (text: string, bad?: boolean) => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t.slice(-2), { id, text, bad }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 6000 : 3000);
    };
    const orig = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(input instanceof Request ? input.headers : init?.headers);
      const isAction = !!h.get('next-action');
      if (!isAction) return orig(input, init);
      const btn = last; last = null; btn?.classList.add('btn-loading'); btn?.setAttribute('aria-busy', 'true');
      setBusy((n) => n + 1);
      try {
        const res = await orig(input, init);
        const to = res.headers.get('x-action-redirect') ?? '';
        if (!res.ok) push('That did not work. Please try again.', true);
        else if (/[?&]error=/.test(to)) push('That did not work. Please check it and try again.', true);
        else push('Done');
        return res;
      } catch (err) { push('No connection. Please try again.', true); throw err; }
      finally { btn?.classList.remove('btn-loading'); btn?.removeAttribute('aria-busy'); setBusy((n) => Math.max(0, n - 1)); }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('submit', onSubmit, true); window.fetch = orig; };
  }, []);

  const on = busy > 0 || navigating;
  return (
    <>
      <div className={`topbar${on ? ' on' : ''}`} role="progressbar" aria-hidden={!on} aria-label="Loading" />
      <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast${t.bad ? ' bad' : ''}`}>{t.text}</div>)}</div>
    </>
  );
}
