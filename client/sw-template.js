// El juego guardado en el teléfono (SC-6, SC-7). Lo genera `offlinePlugin` (vite.config.ts) en cada compilación con
// su versión y la lista de archivos; al cambiar, el teléfono baja la versión nueva en silencio y la usa la próxima vez
// que se abre.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const APP = `app-${VERSION}`;
// Las fotos y sonidos del mundo (del servidor): se guardan por su nombre, sin la dirección del servidor (que cambia
// con el túnel) ni la contraseña.
const MEDIA = 'media';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP);
      await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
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
  // Lo que cambia (el mundo, dónde está el servidor) siempre se pregunta; el juego ya sabe qué hacer sin conexión.
  if (url.pathname === '/world' || url.pathname === '/servidor.json' || url.pathname === '/sw.js') return;
  // Abrir la app: la página guardada, aunque traiga ?room= u otros parámetros.
  if (request.mode === 'navigate') {
    event.respondWith(cacheFirst(APP, new Request('/index.html'), request));
    return;
  }
  event.respondWith(cacheFirst(APP, new Request(url.pathname), request));
});

async function cacheFirst(cacheName, key, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(key, response.clone());
  return response;
}
