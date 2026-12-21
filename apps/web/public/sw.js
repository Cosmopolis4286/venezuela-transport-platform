/* Service worker of the VTP website. Deliberately small:
 *  - static build files (`/_next/static`) and the icon: cache first, they never change under the same URL;
 *  - booking pages the person chose to save ("Guardar boleto sin conexión"): network first, but when the
 *    network fails or takes more than NETWORK_WAIT_MS (weak signal) the saved copy is shown;
 *  - any other page: network only, with `/offline.html` when there is no network at all.
 * Nothing else is stored, so nobody's data is kept without them asking for it. */
const STATIC_CACHE = 'vtp-static-v1';
const TICKETS_CACHE = 'vtp-saved-tickets-v1'; // keep in sync with save-offline.tsx
const OFFLINE_URL = '/offline.html';
const NETWORK_WAIT_MS = 6000;
const SAVED_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const TICKET_PATH = /^\/(?:(?:es|en|pt-br)\/reserva|portal\/bookings)\/[^/]+\/?$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, '/icon.svg']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== STATIC_CACHE && name !== TICKETS_CACHE) await caches.delete(name);
      }
      // Saved tickets expire after 30 days.
      const cache = await caches.open(TICKETS_CACHE);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        const savedAt = Number(response && response.headers.get('x-saved-at'));
        if (!savedAt || Date.now() - savedAt > SAVED_MAX_AGE_MS) await cache.delete(request);
      }
      await self.clients.claim();
    })(),
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function savedTicket(request, url) {
  const cache = await caches.open(TICKETS_CACHE);
  const saved = await cache.match(url.pathname);
  if (!saved) return page(request); // not saved: like any other page
  try {
    return await withTimeout(fetch(request), NETWORK_WAIT_MS);
  } catch {
    return saved;
  }
}

async function page(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(STATIC_CACHE);
    return (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

async function staticFile(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/') || url.pathname === '/icon.svg') {
    event.respondWith(staticFile(request));
  } else if (request.mode === 'navigate') {
    event.respondWith(TICKET_PATH.test(url.pathname) ? savedTicket(request, url) : page(request));
  }
});
