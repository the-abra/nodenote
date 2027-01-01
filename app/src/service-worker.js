// The production build injects REVISION and exact hashed asset names (default Milky Way WebP).
// API requests, PHP endpoints and runtime config.json always bypass the cache.
// Unchanged hashed assets are copied from prior caches on update (zero re-download).
// Guards against caching InfinityFree HTML __test cookie challenge pages over assets.
const PREFIX = 'nodenote:' + self.registration.scope + ':';
// Precache only the panorama this device actually draws.
const compact = new URL(self.location.href).searchParams.get('sky') === '2k';
const CACHE = PREFIX + REVISION + (compact ? ':2k' : ':4k');
const MEDIA_CACHE = PREFIX + 'media-v1';
const HASHED_RE = /\/assets\/.+-[A-Za-z0-9_-]{8}\.(?:js|css|woff2|webp|png|svg)$/;
const isRuntimeAsset = pathname => /\/assets\/[^/]+\.webp$/i.test(pathname);
const isAmbientAsset = pathname => /\/(?:ambient\.webm|ambient-cover\.webp)$/i.test(pathname);
const here = path => new URL(path, self.registration.scope).href;
const skipSky = compact ? 'milky-way-4k' : 'milky-way-2k';
const files = new Set(FILES.filter(path => !path.includes(skipSky)).map(here));

async function serveCachedMedia(request, cached) {
  const range = request.headers.get('range');
  if (!range) return cached;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  const buf = await cached.arrayBuffer();
  const total = buf.byteLength;
  if (!m || total === 0) return cached;
  let start, end;
  if (m[1] === '' && m[2] !== '') {
    const len = Number(m[2]);
    start = Math.max(0, total - len);
    end = total - 1;
  } else {
    start = m[1] ? Number(m[1]) : 0;
    end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
  }
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
  }
  const chunk = buf.slice(start, end + 1);
  const fallbackType = /\.webm$/i.test(request.url) ? 'audio/webm' : 'image/webp';
  return new Response(chunk, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cached.headers.get('content-type') || fallbackType,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(chunk.byteLength)
    }
  });
}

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
    const priorNames = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE);
    const priorCaches = await Promise.all(priorNames.map(name => caches.open(name)));
    await Promise.allSettled([...files].map(async key => {
      try {
        if (HASHED_RE.test(key)) {
          for (const old of priorCaches) {
            const hit = await old.match(key);
            if (hit && await isValidAssetResponse(key, hit)) {
              await cache.put(key, hit);
              return;
            }
          }
        }
        const res = await fetch(key, { credentials: 'same-origin' });
        if (await isValidAssetResponse(key, res)) await cache.put(key, res);
      } catch { /* Transient hiccup; individual asset will be fetched and cached on demand. */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE && name !== MEDIA_CACHE) await caches.delete(name);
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
  const isSessionCheck = url.searchParams.has('session_check');
  url.search = '';
  const key = url.href === here('./') ? here('index.html') : url.href;
  if (isAmbientAsset(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      let cached = await cache.match(key);
      if (!cached) {
        try {
          const full = await fetch(key, { credentials: 'same-origin' });
          if (!await isValidAssetResponse(key, full)) return full;
          await cache.put(key, full.clone());
          cached = full;
        } catch {
          return Response.error();
        }
      }
      return serveCachedMedia(request, cached);
    })());
    return;
  }
  if (!files.has(key) && !isRuntimeAsset(url.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.mode === 'navigate') {
      if (isSessionCheck) {
        try {
          const response = await fetch(request);
          if (await isValidAssetResponse(key, response)) {
            cache.put(key, response.clone()).catch(() => {});
            return response;
          }
          if (response.ok) return response;
        } catch { /* Offline: serve the cached shell. */ }
        return (await cache.match(key)) || Response.error();
      }
      const cached = await cache.match(key);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (await isValidAssetResponse(key, response)) {
          cache.put(key, response.clone()).catch(() => {});
          return response;
        }
        if (response.ok) return response;
      } catch { /* Offline fallback handled below. */ }
      return Response.error();
    }
    const cached = await cache.match(key);
    if (cached) return cached;
    const response = await fetch(request, { credentials: 'same-origin' });
    if (await isValidAssetResponse(key, response)) {
      cache.put(key, response.clone()).catch(() => {});
    }
    return response;
  })());
});
