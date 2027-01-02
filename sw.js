// Bukas service worker: versioned app shell (page + scripts served together from one cache), push notifications.
// Bump VERSION on EVERY deploy: that is what ships the new page and scripts to installed apps.
const VERSION = 'doo-v98';
const SHELL = ['./', 'styles.css', 'boot.js', 'splash.js', 'app.js', 'store.js', 'auth.js', 'social.js', 'util.js', 'sidebar.js', 'clocks.js', 'chime.js', 'plan.js', 'people.js', 'counters.js', 'quick.js', 'ics.js', 'push.js', 'tour.js', 'folders.js', 'grades.js', 'gradecalc.js', 'love.js', 'widgets.js', 'booth.js', 'boothlook.js', 'letters.js', 'crop.js', 'today.js', 'frhome.js', 'studyload.js', 'loads.js', 'update.js', 'finance.js', 'finhome.js', 'pays.js', 'triphome.js', 'dues.js', 'remind.js', 'reminders.js', 'drag.js', 'minical.js', 'types.js', 'trips.js', 'settle.js', 'inbox.js', 'search.js', 'colors.js', 'scenes.js', 'starry.js', 'wilds.js', 'pic.js', 'look.js',
  'firebase-config.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/starry-night.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const SHELL_PATHS = new Set(SHELL.map(u => new URL(u, self.location).pathname));
const put = (req, res) => caches.open(VERSION).then(c => c.put(req, res));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const same = url.origin === location.origin;
  if (same && url.pathname.startsWith('/api/')) return; // server functions: always live
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  const sdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'); // versioned SDK files: cache so sign-in works offline
  if (!same && !font && !sdk) return; // leave Firebase API / other traffic alone

  // App shell: page and scripts from this version's cache only (no background refresh), so they always match.
  // A new deploy arrives as a new service worker that precaches the new shell, then takes over.
  const shell = same && (req.mode === 'navigate' || SHELL_PATHS.has(url.pathname));
  if (shell) {
    const key = req.mode === 'navigate' ? './' : req;
    e.respondWith(caches.open(VERSION).then(c => c.match(key, { ignoreSearch: true })).then(hit => hit || fetch(req)).catch(() => fetch(req)));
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
