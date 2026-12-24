// Keeps the game available offline once it has been opened from the website.
const CACHE = 'deathstack-1.0.0'; // build.py stamps the version in
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./']).catch(() => {})));
  self.skipWaiting();
});
self.addEventListener('activate', e =>
  e.waitUntil(
    caches
      .keys()
      .then(names =>
        Promise.all(
          names.filter(n => n.startsWith('deathstack-') && n !== CACHE).map(n => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
  )
);
// Newest copy when online, the cached one when not.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        const copy = r.clone();
        if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy));
        return r;
      })
      .catch(() => caches.match(e.request).then(m => m || caches.match('./')))
  );
});
