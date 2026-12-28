// Faces and Places offline support for the Map of Ireland.
// Pages ask for files to be saved (button "Save for offline"); this worker serves them when the network is unavailable.
const CACHE = 'pf-ireland-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('pf-ireland-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      return res;
    } catch (err) {
      const c = await caches.open(CACHE);
      const hit = await c.match(e.request, {ignoreSearch: e.request.mode === 'navigate'});
      if (hit) return hit;
      throw err;
    }
  })());
});
