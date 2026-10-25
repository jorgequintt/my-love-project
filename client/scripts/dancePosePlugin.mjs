import { writeFile } from 'node:fs/promises';

// Solo en desarrollo: el editor de poses (?modelos=pose) guarda lo que Jorge ajustó en src/couple/dancePose.json.
const FILE = new URL('../src/couple/dancePose.json', import.meta.url);

export function dancePosePlugin() {
  return {
    name: 'dance-pose',
    // Guardar no recarga nada: el editor ya tiene esos valores, y el juego los toma la próxima vez que se abre.
    handleHotUpdate({ file }) {
      if (file.endsWith('/src/couple/dancePose.json')) return [];
    },
    configureServer(server) {
      server.middlewares.use('/__dance-pose', (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end();
          return;
        }
        let body = '';
        request.on('data', (chunk) => (body += chunk));
        request.on('end', async () => {
          try {
            const pose = JSON.parse(body);
            if (!pose || typeof pose !== 'object' || !pose.waltz || !pose.kiss) throw new Error('pose incompleta');
            await writeFile(FILE, `${JSON.stringify(pose, null, 2)}\n`);
            response.statusCode = 200;
            response.end('ok');
          } catch (error) {
            response.statusCode = 400;
            response.end(String(error));
          }
        });
      });
    },
  };
}
