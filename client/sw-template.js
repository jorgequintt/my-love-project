// El juego guardado en el teléfono. Lo genera `offlinePlugin` (vite.config.ts) en cada compilación con su versión y
// cada archivo con su huella. Al cambiar, el teléfono baja en silencio solo los archivos cuya huella cambió (lo demás lo
// copia de lo que ya tenía) y usa la versión nueva la próxima vez que se abre.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const APP = `app-${VERSION}`;
// Las fotos y sonidos del mundo (del servidor): se guardan por su nombre, sin la dirección del servidor (que cambia
// con el túnel) ni la contraseña.
const MEDIA = 'media';

// Cada archivo se guarda con su huella: si no cambió de una versión a otra, es el mismo.
const key = (file) => `${file}?v=${FILES[file]}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP);
      for (const file of Object.keys(FILES)) {
        if (await cache.match(key(file))) continue;
        const kept = await caches.match(key(file));
        if (kept) {
          await cache.put(key(file), kept);
          continue;
        }
        const response = await fetch(new Request(file, { cache: 'reload' }));
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        await cache.put(key(file), response);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('app-') && name !== APP) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Fotos y sonidos: primero lo guardado; si no está, se baja y se guarda.
  const media = url.pathname.match(/^\/media\/([^/?]+)$/);
  if (media) {
    event.respondWith(cacheFirst(MEDIA, new Request(`${self.location.origin}/__media/${media[1]}`), request));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // Abrir la app: la página guardada, aunque traiga ?room= u otros parámetros (las otras páginas, como instalar.html,
  // son ellas mismas).
  if (request.mode === 'navigate') {
    const page = url.pathname !== '/' && FILES[url.pathname] ? url.pathname : '/index.html';
    event.respondWith(cacheFirst(APP, new Request(key(page)), new Request(page)));
    return;
  }
  // Lo que no es parte del juego (el mundo, dónde está el servidor, sw.js) siempre se pregunta.
  if (!FILES[url.pathname]) return;
  event.respondWith(cacheFirst(APP, new Request(key(url.pathname)), new Request(url.pathname)));
});

async function cacheFirst(cacheName, key, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(key, response.clone());
  return response;
}
