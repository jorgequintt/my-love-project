import { spawn } from 'node:child_process';
import { deploy, isPublished, writeServer } from './pages.mjs';

/**
 * Para jugar (SC-8a): levanta el servidor de producción y el túnel, y cuando el túnel da su enlace de hoy, lo deja en
 * `servidor.json` de Pages para que la app instalada lo encuentre. Ctrl-C apaga todo.
 * Uso: npm run produccion
 */
const PORT = 8788;
const server = spawn('node', ['src/main.ts'], { cwd: new URL('../server/', import.meta.url).pathname, env: { ...process.env, MLP_ENV: 'prod', PORT: String(PORT) }, stdio: 'inherit' });
const tunnel = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });

let announced = false;
const watch = (chunk) => {
  const match = String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!match || announced) return;
  announced = true;
  const url = match[0];
  console.log(`\n♡ Túnel listo: ${url}`);
  if (!isPublished()) {
    console.log('  (El juego todavía no está en Pages: se abre directo con ese enlace.)\n');
    return;
  }
  writeServer(url);
  console.log('  Avisando a Pages del enlace de hoy…');
  deploy()
    .then(() => console.log('♡ Listo: la app encuentra el servidor sola.\n'))
    .catch((error) => console.error(`✗ No se pudo avisar a Pages: ${error.message}. La app jugará sin conexión hasta que se arregle.\n`));
};
tunnel.stdout.on('data', watch);
tunnel.stderr.on('data', watch);

const stop = () => {
  tunnel.kill();
  server.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => {
  console.error(`El servidor se detuvo (${code}).`);
  tunnel.kill();
  process.exit(code ?? 1);
});
tunnel.on('exit', (code) => {
  console.error(`El túnel se detuvo (${code}).`);
  server.kill();
  process.exit(code ?? 1);
});
