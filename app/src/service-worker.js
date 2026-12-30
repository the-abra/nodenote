// The production build injects REVISION and exact hashed asset names (including Milky Way WebP).
// API requests, PHP endpoints and runtime config.json always bypass the cache.
const PREFIX = 'nodenote:' + self.registration.scope + ':';
const CACHE = PREFIX + REVISION;
const here = path => new URL(path, self.registration.scope).href;
const files = new Set(FILES.map(here));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...files]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (/\.php$|\/config\.json$/i.test(url.pathname)) return;
  url.search = '';
  const key = url.href === here('./') ? here('index.html') : url.href;
  if (!files.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.mode === 'navigate') {
      try {
        const response = await fetch(request);
        if (response.ok) return response;
      } catch { /* Offline: serve the matching cached shell. */ }
    }
    return (await cache.match(key)) || fetch(request);
  })());
});
