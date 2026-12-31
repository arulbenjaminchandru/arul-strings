/* Keeps the app working offline once it has loaded. Change V after an update. */
const V = 'arul-strings-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const big = /\/(vendor|audio)\//.test(u.pathname), keep = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; };
  e.respondWith(big ? caches.match(e.request).then(m => m || fetch(e.request).then(keep)) : fetch(e.request).then(keep).catch(() => caches.match(e.request)));
});
