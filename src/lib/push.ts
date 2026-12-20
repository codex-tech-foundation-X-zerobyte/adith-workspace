'use client';
import { browserClient } from '@/lib/supabase/browser';

// Web Push registration for this browser (Codex shape). The public VAPID key is safe to expose;
// the private key lives only in Supabase function secrets.
export const vapidPublicKey = () => process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(base64: string): Uint8Array {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// Ask permission (must come from a click), subscribe, and hand the endpoint to the signed-in user.
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) return { ok: false, message: 'This browser does not support push notifications. On iPhone, add ADITH to your Home Screen first, then open it from there.' };
  if (!vapidPublicKey()) return { ok: false, message: 'Push is not set up yet on the server.' };
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, message: 'Notifications are blocked for this site. Allow them in your browser settings, then try again.' };
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey()) as BufferSource }));
  const { error } = await browserClient().rpc('register_push_subscription', {
    p_endpoint: sub.endpoint, p_subscription: sub.toJSON(), p_user_agent: navigator.userAgent,
  });
  if (error) return { ok: false, message: 'Could not register this device: ' + error.message };
  return { ok: true, message: 'Push notifications are on for this device.' };
}

export async function disablePush(): Promise<{ ok: boolean; message: string }> {
  const sub = await currentSubscription();
  if (sub) {
    await browserClient().rpc('unregister_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe().catch(() => false);
  }
  return { ok: true, message: 'Push notifications are off for this device.' };
}

// Signing out must not leave this browser notifying the previous person.
export async function removePushOnSignOut(): Promise<void> {
  try {
    const sub = await currentSubscription();
    if (sub) {
      await browserClient().rpc('unregister_push_subscription', { p_endpoint: sub.endpoint });
      await sub.unsubscribe().catch(() => false);
    }
  } catch { /* sign-out still proceeds */ }
}
