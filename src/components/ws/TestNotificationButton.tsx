'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { browserClient } from '@/lib/supabase/browser';
import { currentSubscription, pushSupported } from '@/lib/push';

// "Send test notification" (Samuel, Batch D): proves delivery on the spot.
// The database creates the in-app row and attempts push to every registered
// device; this button says plainly what happened, including when this
// device has no push subscription yet.
export default function TestNotificationButton({ primary = false }: { primary?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const send = async () => {
    setBusy(true); setMsg('');
    try {
      const thisDevice = pushSupported() ? !!(await currentSubscription().catch(() => null)) : false;
      const { data, error } = await browserClient().rpc('send_test_notification');
      if (error) { setMsg('Could not send: ' + error.message); return; }
      const r = (data ?? {}) as { throttled?: boolean; devices?: number; push_enabled?: boolean };
      const devices = r.devices ?? 0;
      if (r.throttled) {
        setMsg('A test was just sent a few seconds ago. Wait a moment, then try again.');
      } else if (devices === 0) {
        setMsg('Test sent. It is in your notification list now. No device is registered for push yet, so nothing can arrive outside the app: turn on push for this device in notification settings (on iPhone, add ADITH to your Home Screen first, then open it from there).');
      } else if (!thisDevice) {
        setMsg(`Test sent. It is in your notification list, and push was attempted to your ${devices} registered device${devices === 1 ? '' : 's'}. This device is not one of them: turn on push here in notification settings to receive it on this phone.`);
      } else {
        setMsg('Test sent. It is in your notification list, and push was attempted to this device. If no banner appears, check that notifications are allowed for ADITH in your device settings.');
      }
      router.refresh();
    } catch {
      setMsg('Could not send the test. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span style={{ display: 'inline-grid', gap: 8, justifyItems: 'start', maxWidth: '100%' }}>
      <button type="button" className={primary ? 'pb pri' : 'pb'} onClick={send} disabled={busy} style={{ height: 38 }}>
        {busy ? 'Sending…' : 'Send test notification'}
      </button>
      {msg && <span role="status" className="mut" style={{ fontSize: 13, lineHeight: 1.55 }}>{msg}</span>}
    </span>
  );
}
