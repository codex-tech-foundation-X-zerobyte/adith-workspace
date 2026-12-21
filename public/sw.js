/* ADITH Workspace service worker: offline shell, network-first pages.
   Authenticated workspace data is never cached: only static assets and the
   public offline page are stored. */
const CACHE = 'adith-shell-v4';
const SHELL = ['/offline', '/icons/192', '/icons/512', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never cache API/auth/workspace data responses.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/hq') || url.pathname.startsWith('/c/') || url.pathname.startsWith('/meet/')) return;

  if (request.mode === 'navigate') {
    // Public pages: network first, cached copy when slow/offline, offline page last.
    const cacheable = !['/login', '/workspace'].includes(url.pathname) && !url.pathname.startsWith('/meet/');
    event.respondWith(
      fetch(request).then((res) => {
        if (cacheable && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
        return res;
      }).catch(async () => (await caches.match(request)) || caches.match('/offline'))
    );
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
        return res;
      }))
    );
  }
});

/* Web Push: payload { title, body, url, tag, kind } from the push-dispatch edge function.
   Not shown when a focused tab is already looking at the app (the in-app list/badge covers it),
   except test notifications. Tap opens the right place, reusing an open tab. */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'ADITH Workspace', body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const watching = windows.some((w) => w.visibilityState === 'visible' && w.focused);
    if (watching && data.kind !== 'test') return;
    await self.registration.showNotification(data.title || 'ADITH Workspace', {
      body: data.body || '',
      icon: '/icons/192',
      badge: '/icons/192',
      tag: data.tag || 'adith',
      renotify: true,
      data: { url: typeof data.url === 'string' && /^\/(?![/\\])/.test(data.url) ? data.url : '/hq/notifications' },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/hq/notifications', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of windows) {
      if (new URL(w.url).origin === self.location.origin) {
        await w.focus();
        if ('navigate' in w) { try { await w.navigate(target); } catch { /* focus is enough */ } }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

// The browser rotated this device's push credentials: tell any open page to register the new ones.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((windows) => windows.forEach((w) => w.postMessage({ type: 'push-subscription-changed' }))));
});
