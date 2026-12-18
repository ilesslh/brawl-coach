// App shell cached for offline use; stats always try the network first. Bump VERSION on each release (and BUILD in js/main.js, shown in the app).
const VERSION = 'brawl-coach-v13';
const SHELL = ['./', './index.html', './js/util.js', './js/data.js', './js/model.js', './js/stats.js', './js/draft.js', './js/scan.js', './js/account.js', './js/progress.js', './js/main.js', './motion.js', './style.css', './manifest.webmanifest', './icons/icon-192.png', './fonts/LilitaOne-latin-2d81a5.woff2', './fonts/LilitaOne-latin-ext-691403.woff2', './fonts/NunitoSans-latin-2032cc.woff2', './fonts/NunitoSans-latin-ext-3aaf2d.woff2', './fonts/fonts.css'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const networkFirst = e.request.mode === 'navigate' || url.pathname.includes('/data/') || url.origin === location.origin && /\.(js|css)$/.test(url.pathname);
  if (networkFirst) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('./index.html'))));
    return;
  }
  // Images (Brawlify CDN), fonts, icons: cache first
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  })));
});
