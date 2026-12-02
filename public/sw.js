// Dijital Medrese – Service Worker
// Ziel: App startet auch ohne Internet, Hadis-/Kur'an-Daten werden beim Lesen zwischengespeichert.
// KI-Anfragen (/.netlify/functions/) werden NIE zwischengespeichert.
const VERSION = 'v1';
const SHELL = `dm-shell-${VERSION}`;
const DATA = `dm-data-${VERSION}`;
const DATA_MAX = 400;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

const trim = async (name, max) => {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.pathname.startsWith('/.netlify/')) return; // KI und Suche: immer live

  // Seite selbst: erst Netz (damit Updates sofort ankommen), offline aus dem Speicher.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(SHELL);
        cache.put('/', res.clone());
        return res;
      } catch {
        return (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // Eigene Dateien mit Hash im Namen (JS/CSS/Bilder): Speicher zuerst.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/'))) {
        (await caches.open(SHELL)).put(req, res.clone());
        trim(SHELL, 80);
      }
      return res;
    })());
    return;
  }

  // Hadis-Einzeldateien, Ayetler und Schriften: Speicher zuerst, dann Netz.
  const cacheable =
    (url.hostname === 'cdn.jsdelivr.net' && /hadith-api@1\/editions\/[a-z]+-[a-z0-9]+\/\d+\.min\.json$/.test(url.pathname)) ||
    url.hostname === 'api.alquran.cloud' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'fonts.googleapis.com';
  if (!cacheable) return;

  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') {
      const cache = await caches.open(DATA);
      await cache.put(req, res.clone());
      trim(DATA, DATA_MAX);
    }
    return res;
  })());
});
