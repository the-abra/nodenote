// The production build injects REVISION and exact hashed asset names (including Milky Way WebP).
// API requests, PHP endpoints and runtime config.json always bypass the cache.
// Also guards against caching InfinityFree HTML __test cookie challenge pages over assets.
const PREFIX = 'nodenote:' + self.registration.scope + ':';
const CACHE = PREFIX + REVISION;
const here = path => new URL(path, self.registration.scope).href;
const files = new Set(FILES.map(here));

async function isValidAssetResponse(key, response) {
  if (!response || !response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  const isHtmlAsset = key.endsWith('.html');
  if (!isHtmlAsset && ct.includes('text/html')) return false;
  if (ct.includes('text/html') || isHtmlAsset) {
    try {
      const sample = (await response.clone().text()).slice(0, 1500);
      if (/(__test|slowaes|\/aes\.js|cookies to continue)/i.test(sample)) return false;
    } catch { return false; }
  }
  return true;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled([...files].map(async key => {
      try {
        const res = await fetch(key, { credentials: 'same-origin' });
        if (await isValidAssetResponse(key, res)) await cache.put(key, res);
      } catch { /* Transient hiccup; individual asset will be fetched on demand. */ }
    }));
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
        if (await isValidAssetResponse(key, response)) {
          cache.put(key, response.clone()).catch(() => {});
          return response;
        }
        // If InfinityFree returned a cookie challenge on navigation, pass it through
        // so the browser can legitimately establish the session cookie.
        if (response.ok) return response;
      } catch { /* Offline: serve the matching cached shell. */ }
    }
    return (await cache.match(key)) || fetch(request);
  })());
});
