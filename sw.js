/* Service worker scoped to the GitHub Pages project path. Never cache API/auth requests. */
const CACHE_PREFIX = 'pompe39-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v25`;
const CORE = ['./', './index.html', './header-banner.webp', './wilayas.js', './audit-engine.js', './data-integrity-engine.js', './algeria-map-69-wilayas.svg', './manifest.webmanifest', './logo.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE)));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Only app-shell files are cached. Firebase, auth and arbitrary same-origin
  // requests remain network-only so user data and tokens never enter CacheStorage.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./index.html', response.clone());
        }
        return response;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./')) || new Response('التطبيق غير متاح دون اتصال. افتح الموقع مرة واحدة مع اتصال بالإنترنت.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
      }
    })());
    return;
  }

  const path = url.pathname;
  const isShellAsset = CORE.some(item => {
    const expected = new URL(item, self.registration.scope).pathname;
    return path === expected;
  });
  if (!isShellAsset) return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
      return response;
    } catch {
      return new Response('', {status: 504, statusText: 'Offline'});
    }
  })());
});
