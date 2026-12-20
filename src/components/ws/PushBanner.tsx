'use client';
import { useEffect, useState } from 'react';
import { currentSubscription, enablePush, pushSupported, removePushOnSignOut, vapidPublicKey } from '@/lib/push';

// One-time banner offering push on this device, plus sign-out cleanup for this browser.
export default function PushBanner() {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const onSubmit = (e: Event) => {
      const form = e.target as HTMLFormElement;
      if (form.action.endsWith('/auth/signout')) void removePushOnSignOut();
    };
    document.addEventListener('submit', onSubmit, true);
    let live = true;
    (async () => {
      if (!pushSupported() || !vapidPublicKey()) return;
      if (localStorage.getItem('adith-push-banner') === 'done') return;
      if (Notification.permission !== 'default') return;
      const sub = await currentSubscription().catch(() => null);
      if (live && !sub) setShow(true);
    })();
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'push-subscription-changed') void enablePush();
    };
    navigator.serviceWorker?.addEventListener?.('message', onMessage);
    return () => { live = false; document.removeEventListener('submit', onSubmit, true); };
  }, []);

  if (!show) return null;
  const done = () => { localStorage.setItem('adith-push-banner', 'done'); setShow(false); };
  return (
    <div className="gl cd" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontSize: 15 }}>Get notified when ADITH is closed</div>
        <div className="mut" style={{ fontSize: 13 }}>{msg || 'Task assignments, approvals, meetings and chat can reach this device as push notifications.'}</div>
      </div>
      <button className="pb pri" style={{ height: 38 }} onClick={async () => { const r = await enablePush(); setMsg(r.message); if (r.ok) done(); }}>Enable notifications</button>
      <button className="pb" style={{ height: 38 }} onClick={done}>Not now</button>
    </div>
  );
}
