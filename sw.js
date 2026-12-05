// Bukas service worker: app shell precache + stale-while-revalidate, push notifications. Bump VERSION on each deploy.
const VERSION = 'doo-v23';
const SHELL = ['./', 'styles.css', 'app.js', 'store.js', 'auth.js', 'social.js', 'util.js', 'sidebar.js', 'plan.js', 'people.js', 'counters.js', 'quick.js', 'ics.js', 'push.js', 'ptr.js', 'tour.js',
  'firebase-config.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const put = (req, res) => caches.open(VERSION).then(c => c.put(req, res));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const same = url.origin === location.origin;
  if (same && url.pathname.startsWith('/api/')) return; // server functions: always live
  if (same && url.pathname.startsWith('/splash/')) return; // splash video: let the browser stream it (range requests)
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  const sdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'); // versioned SDK files: cache so sign-in works offline
  if (!same && !font && !sdk) return; // leave Firebase API / other traffic alone

  if (req.mode === 'navigate') { // network first for HTML so updates land quickly
    e.respondWith(fetch(req).then(res => { if (res.ok) put('./', res.clone()); return res; }).catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: same }).then(hit => {
    const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});

// Push: { title, body, tag, url }
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Bukas', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ open: url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
