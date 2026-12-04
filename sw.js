/* © 2026 Sitio. All rights reserved. Not open source: see LICENSE. */
// Sitio service worker: keeps the app shell available offline.
const CACHE = 'sitio-v210';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'i18n.js', 'data.js', 'config.js', 'manifest.webmanifest', 'fonts/manrope.woff', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // The version check always asks the network
  if (url.pathname.endsWith('version.txt')) return;
  // Open straight from the saved copy, then refresh it in the background (fast even on a slow connection).
  // When a new version is out, the app clears these copies and reloads, so updates still arrive.
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: url.pathname.endsWith('/') || url.pathname.endsWith('index.html') }).then(hit => {
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r && r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  })));
});

// Recap notifications
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Sitio', { body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const url = (e.notification.data && e.notification.data.url) || './';
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'recap', url }); return c.focus(); } }
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
