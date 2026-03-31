// ============================================================
//  Workout Planner — Service Worker
//  Strategia: Cache First per risorse statiche,
//             Network First per le CDN esterne
// ============================================================

const CACHE_NAME = 'workout-planner-v1';

// Risorse locali da mettere in cache subito all'installazione
const STATIC_ASSETS = [
  './index.html',
  './manifest.json'
];

// Librerie CDN esterne da mettere in cache al primo utilizzo
const CDN_HOSTS = [
  'cdnjs.cloudflare.com',
  'cdn.tailwindcss.com'
];

// ── INSTALL ──────────────────────────────────────────────────
// Mette in cache i file statici locali subito
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Pre-caching static assets');
      return cache.addAll(STATIC_ASSETS);
    })
  );
  // Attiva subito senza aspettare che le vecchie schede vengano chiuse
  self.skipWaiting();
});

// ── ACTIVATE ─────────────────────────────────────────────────
// Rimuove le vecchie cache quando si aggiorna il SW
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => {
            console.log('[SW] Deleting old cache:', key);
            return caches.delete(key);
          })
      )
    )
  );
  // Prende controllo di tutte le schede aperte subito
  self.clients.claim();
});

// ── FETCH ────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Ignora richieste non-GET (POST, ecc.)
  if (event.request.method !== 'GET') return;

  // Ignora richieste a IndexedDB e chrome-extension
  if (url.protocol === 'chrome-extension:') return;

  const isCDN = CDN_HOSTS.some(host => url.hostname.includes(host));

  if (isCDN) {
    // CDN: Stale-While-Revalidate
    // → risponde subito dalla cache, aggiorna in background
    event.respondWith(staleWhileRevalidate(event.request));
  } else {
    // File locali: Cache First
    // → se in cache risponde subito, altrimenti rete + salva in cache
    event.respondWith(cacheFirst(event.request));
  }
});

// ── STRATEGIE ────────────────────────────────────────────────

// Cache First: ideale per file locali (index.html, manifest.json)
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    // Offline e non in cache: ritorna pagina di fallback se disponibile
    const fallback = await caches.match('./index.html');
    return fallback || new Response('Offline — riapri l\'app quando sei connesso.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

// Stale-While-Revalidate: ideale per CDN (React, Tailwind, jsPDF…)
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  // Aggiorna in background (non blocca la risposta)
  const fetchPromise = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);

  // Risponde subito se in cache, altrimenti aspetta la rete
  return cached || fetchPromise;
}
