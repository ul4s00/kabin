/* Kabin Telefon service worker: yalnızca uygulama kabuğunu önbelleğe alır.
   API (/v1/...) isteklerine hiç dokunmaz; çevrimdışı veri uygulamanın kendi
   localStorage önbelleğinden gelir. */
const CACHE = 'kabin-phone-shell-1';
const SCOPE = new URL(self.registration.scope).pathname; // "/app/"
const STATIC = ['', 'manifest.webmanifest', 'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(STATIC.map((p) => SCOPE + p));
    // index.html'deki derlenmiş (adı özetli) JS/CSS dosyalarını da önceden al
    const html = await (await cache.match(SCOPE)).text();
    const assets = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await cache.addAll(assets);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return; // API ve dış adresler: dokunma

  if (req.mode === 'navigate') {
    // Sayfa: önce ağ (yeni sürüm gelsin), yoksa önbellekteki kabuk
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(SCOPE, copy)); }
      return res;
    }).catch(async () => (await caches.match(SCOPE)) || Response.error()));
    return;
  }

  // Derlenmiş dosyalar ve simgeler: önce önbellek, yoksa ağ ve önbelleğe ekle
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
