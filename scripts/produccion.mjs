import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { DEPLOY_DIR, deploy, isPublished, writeServer } from './pages.mjs';

/**
 * Para jugar: levanta el servidor de producción y el túnel fijo de Cloudflare (`nuestra-casita`, creado con
 * `cloudflared tunnel create`), que lo deja siempre en la misma dirección, con el certificado de Google que acepta el
 * iPhone 7 (iOS 15). Antes, un túnel rápido daba un enlace distinto cada vez y había que avisarle a Pages; ahora solo
 * se avisa si `servidor.json` todavía no apunta a la dirección fija (la primera vez). Ctrl-C apaga todo.
 * Uso: npm run produccion
 */
const PORT = 8788;
const TUNNEL = 'nuestra-casita';
export const SERVER_URL = 'https://servidor.nuestracasita.party';

const server = spawn('node', ['src/main.ts'], { cwd: new URL('../server/', import.meta.url).pathname, env: { ...process.env, MLP_ENV: 'prod', PORT: String(PORT) }, stdio: 'inherit' });
const tunnel = spawn('cloudflared', ['tunnel', 'run', '--url', `http://localhost:${PORT}`, TUNNEL], { stdio: ['ignore', 'pipe', 'pipe'] });

let announced = false;
const watch = (chunk) => {
  if (announced || !/Registered tunnel connection/.test(String(chunk))) return;
  announced = true;
  console.log(`\n♡ Túnel listo: ${SERVER_URL}`);
  if (!isPublished()) {
    console.log('  (El juego todavía no está en Pages: se abre directo con ese enlace.)\n');
    return;
  }
  if (pointsHere()) return;
  // La primera vez: la app guardada en el teléfono pregunta a Pages dónde está el servidor.
  writeServer(SERVER_URL);
  console.log('  Avisando a Pages de la dirección fija…');
  deploy()
    .then(() => console.log('♡ Listo: la app encuentra el servidor sola.\n'))
    .catch((error) => console.error(`✗ No se pudo avisar a Pages: ${error.message}. La app jugará sin conexión hasta que se arregle.\n`));
};
tunnel.stdout.on('data', watch);
tunnel.stderr.on('data', watch);

function pointsHere() {
  const file = `${DEPLOY_DIR}servidor.json`;
  if (!existsSync(file)) return false;
  try {
    return JSON.parse(readFileSync(file, 'utf8')).url === SERVER_URL;
  } catch {
    return false;
  }
}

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
