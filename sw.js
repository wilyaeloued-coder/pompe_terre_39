/* Service Worker — نظام متابعة الشحنات
   - الشبكة أولاً للصفحة والسكربتات (يحصل المتصل دائماً على آخر نسخة) مع الرجوع للنسخة المخزنة دون اتصال.
   - الكاش أولاً للصور والخرائط والأيقونات.
   - لا يعترض أي طلب خارج هذا الموقع: طلبات Cloudflare Worker API (Auth / REST) تمر مباشرة دون تخزين. */
const CACHE = 'pompe-terre-v26';
const CORE = [
  './', './index.html', './manifest.webmanifest', './wilayas.js', './audit-engine.js', './data-integrity-engine.js',
  './logo.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './algeria-map-69-wilayas.svg', './header-banner.webp'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(
    CORE.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => null))
  )));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('pompe-terre-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const isStatic = url => /\.(?:png|jpe?g|webp|svg|ico|woff2?)$/i.test(url.pathname);

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase وغيره: مباشرة من الشبكة

  if (isStatic(url)) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  event.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    } catch (e) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const page = await caches.match('./index.html'); if (page) return page; }
      return new Response('دون اتصال', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
