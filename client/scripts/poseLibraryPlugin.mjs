import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { validatePoseLibrary } from '../src/couple/poseSchema.mjs';
const FILE = new URL('../src/couple/authoredPoses.json', import.meta.url);
export function poseLibraryPlugin() {
  return {
    name: 'pose-library',
    handleHotUpdate({ file }) { if (file.endsWith('/src/couple/authoredPoses.json')) return []; },
    configureServer(server) {
      server.middlewares.use('/__pose-library', async (request, response) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        try {
          if (request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) { response.statusCode = 403; response.end('{"error":"Origen no permitido"}'); return; }
        } catch { response.statusCode = 400; response.end('{"error":"Origen inválido"}'); return; }
        if (request.method === 'GET') {
          try { response.end(await readFile(FILE, 'utf8')); }
          catch { response.statusCode = 500; response.end('{"error":"No se pudo leer el archivo de poses"}'); }
          return;
        }
        if (request.method !== 'POST') { response.statusCode = 405; response.end('{}'); return; }
        if (!request.headers['content-type']?.startsWith('application/json')) { response.statusCode = 415; response.end('{}'); return; }
        let body = '', large = false;
        request.on('data', chunk => { if (large) return; body += chunk; if (Buffer.byteLength(body) > 262144) { large = true; response.statusCode = 413; response.end('{"error":"Archivo demasiado grande"}'); } });
        request.on('end', async () => {
          if (large) return;
          const temporary = new URL(`./authoredPoses.${crypto.randomUUID()}.tmp`, FILE);
          try {
            const library = validatePoseLibrary(JSON.parse(body));
            await writeFile(temporary, JSON.stringify(library, null, 2) + '\n');
            await rename(temporary, FILE);
            response.end('{"ok":true}');
          } catch (error) {
            await unlink(temporary).catch(() => {});
            response.statusCode = 400; response.end(JSON.stringify({ error: String(error) }));
          }
        });
      });
    },
  };
}
