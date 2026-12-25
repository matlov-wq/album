// Our Family Album — keeps the album readable with no signal.
// Code and settings: straight to the network, falling back to the cache when there is none, so a new version
// and a changed Firebase setting always arrive. Pictures and the encrypted data never change once written,
// so those are served from the cache first and the album stays fast.
const V = 'album-202612250105';
const SHELL = ['./','index.html','app.js','lock.js','config.js','fflate.js','manifest.webmanifest','icon-192.png','icon-512.png'];
const FRESH = /\/(index\.html|app\.js|lock\.js|config\.js|manifest\.webmanifest)$|\/$/;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== V).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('message', (e) => { if (e.data === 'flush') caches.keys().then((k) => k.forEach((n) => caches.delete(n))); });
const keep = (req, res) => { if (res && res.ok && res.type === 'basic') { const c = res.clone(); caches.open(V).then((k) => k.put(req, c)); } return res; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Firebase and Google go straight to the network
  if (FRESH.test(u.pathname)) { e.respondWith(fetch(e.request).then((r) => keep(e.request, r)).catch(() => caches.match(e.request))); return; }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => keep(e.request, r))));
});
