'use client';
// One stable id per browser/device, so a viewer likes once per broadcast
// and comment rate limiting can tell sessions apart. Only a hash of it
// (with the IP) is ever stored server-side.
export function liveSessionId(): string {
  try {
    let id = localStorage.getItem('adith-live-session');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('adith-live-session', id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}
