/* Offline support. Map tiles: saved copy first. Everything else: network first, saved copy when offline. */
const APP = 'vicedex-app-5', TILES = 'vicedex-tiles-1';
const FILES = ['./', 'index.html', 'css/app.css', 'js/store.js', 'js/icons.js', 'js/app.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'fonts/gabarito.woff2', 'manifest.webmanifest', 'icons/icon-192.png', 'data/codes.json', 'data/landmarks.json', 'data/missions.json', 'data/guides.json', 'tiles/index.json',
  'tiles/0_0_0.json', 'tiles/1_0_0.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('vicedex-') && k !== APP && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const tile = /\/tiles\/\d/.test(url.pathname);
  e.respondWith((async () => {
    if (tile) { const hit = await caches.match(e.request); if (hit) return hit; }
    try {
      const res = await (tile ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' })); // always check for a newer version
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(tile ? TILES : APP).then(c => c.put(e.request, copy)).catch(() => {})); }
      return res;
    } catch (err) {
      return (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await caches.match('index.html')) || Response.error();
    }
  })());
});
