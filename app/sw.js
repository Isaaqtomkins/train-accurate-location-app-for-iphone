const SHELL = 'railsnap-v9', TILES = 'railsnap-tiles', TRACKS = 'railsnap-tracks-2026-12', MAX = 1200;
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'core.js', 'feedback.js', 'manifest.webmanifest', 'icon-180.png', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== TILES && k !== TRACKS).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin && u.pathname.includes('/tracks/')) { // rename TRACKS when the track files change
    e.respondWith((async () => {
      const c = await caches.open(TRACKS), old = await c.match(e.request);
      if (old) return old;
      const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r;
    })());
  } else if (u.origin === location.origin) { // newest app when online, saved copy when not
    e.respondWith((async () => {
      const c = await caches.open(SHELL), old = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (!old) return net;
      return Promise.race([net.catch(() => old), new Promise(r => setTimeout(() => r(old), 2500))]);
    })());
  } else if (u.hostname === 'tiles.openfreemap.org') {
    e.respondWith((async () => {
      const c = await caches.open(TILES), old = await c.match(e.request);
      if (old) return old;
      const r = await fetch(e.request);
      if (r.ok) { c.put(e.request, r.clone()); if (Math.random() < .02) c.keys().then(k => k.slice(0, Math.max(0, k.length - MAX)).forEach(x => c.delete(x))); }
      return r;
    })());
  }
});
