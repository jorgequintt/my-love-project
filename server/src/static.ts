import { existsSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

// El cliente ya compilado (`npm run build` en client/). Así un solo puerto sirve el juego y el servidor,
// que es lo que necesita cualquier dirección pública (un túnel o un hosting).
const DIST = fileURLToPath(new URL('../../client/dist/', import.meta.url));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.webmanifest': 'application/manifest+json',
};
// Lo que sí se achica al comprimir (las imágenes y el audio ya vienen comprimidos).
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.glb', '.svg', '.webmanifest']);

// `etag`: la huella del contenido. El teléfono guarda lo que bajó y la próxima vez pregunta si cambió; si no, se le
// responde «igual» (304) sin mandar nada: los personajes y la canción no se bajan en cada visita.
type Entry = { data: Buffer; gzipped: Buffer | null; type: string; immutable: boolean; etag: string };
const cache = new Map<string, Entry>();

export const hasClientBuild = () => existsSync(`${DIST}index.html`);

function load(path: string): Entry | null {
  const cached = cache.get(path);
  if (cached) return cached;
  if (!existsSync(path) || !statSync(path).isFile()) return null;
  const data = readFileSync(path);
  const ext = extname(path).toLowerCase();
  const entry: Entry = {
    data,
    gzipped: COMPRESSIBLE.has(ext) && data.length > 1024 ? gzipSync(data) : null,
    type: TYPES[ext] ?? 'application/octet-stream',
    // Vite pone el hash del contenido en el nombre de todo lo de /assets: nunca cambia.
    immutable: path.startsWith(`${DIST}assets${sep}`),
    etag: `"${createHash('sha1').update(data).digest('base64url').slice(0, 20)}"`,
  };
  cache.set(path, entry);
  return entry;
}

/** Sirve un archivo del cliente; las rutas desconocidas reciben index.html. Devuelve false si no hay cliente compilado. */
export function serveClient(request: IncomingMessage, response: ServerResponse, pathname: string) {
  if (!hasClientBuild()) return false;
  const relative = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  const path = `${DIST}${relative}`;
  const entry = (path.startsWith(DIST) && relative && load(path)) || load(`${DIST}index.html`)!;
  const gzip = entry.gzipped && String(request.headers['accept-encoding'] ?? '').includes('gzip');
  const cacheControl = entry.immutable ? 'public, max-age=31536000, immutable' : 'no-cache';
  if (request.headers['if-none-match'] === entry.etag) {
    response.writeHead(304, { etag: entry.etag, 'cache-control': cacheControl });
    response.end();
    return true;
  }
  response.writeHead(200, {
    'content-type': entry.type,
    'cache-control': cacheControl,
    etag: entry.etag,
    ...(gzip ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}),
  });
  response.end(gzip ? entry.gzipped : entry.data);
  return true;
}
