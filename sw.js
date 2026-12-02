// Service worker : l'app s'ouvre instantanément et marche sans réseau. Ses fichiers sont gardés dans l'appareil
// sous une version calculée d'après leur contenu (scripts/construire.mjs) : une mise à jour arrive comme une nouvelle
// version, installée en entier avant de remplacer l'ancienne ; l'app se recharge ensuite d'elle-même au bon moment (app.js).
// (La compta, elle, n'est jamais ici : elle est dans la base de l'app, voir js/stockage.js.)
const CACHE = 'volkov--yXB1FeoOK3T';
const FICHIERS = ['./', './style.css', './manifest.webmanifest', './js/garde.js', './js/app.js', './js/base.js', './js/vues.js', './js/compta.js',
  './js/stockage.js', './icones/icone-180.png?v=2', './icones/icone-192.png?v=2'];

self.addEventListener('install', (e) => {
  // « reload » : les fichiers viennent de l'hébergement, pas d'un cache intermédiaire
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('volkov-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const page = e.request.mode === 'navigate';
    const local = await cache.match(page ? './' : e.request, { ignoreSearch: true });
    if (local) return local;
    try {
      const r = await fetch(e.request);
      if (r.ok && r.type === 'basic') cache.put(e.request, r.clone());
      return r;
    } catch {
      return (page && await cache.match('./')) || Response.error();
    }
  })());
});
