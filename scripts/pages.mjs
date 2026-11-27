import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

// El juego en Cloudflare Pages: una carpeta con el juego compilado y `servidor.json` (dónde está hoy el
// servidor), que se sube entera; Pages solo transfiere lo que cambió.
export const PROJECT = 'nuestra-casita';
export const DEPLOY_DIR = new URL('../deploy/pages/', import.meta.url).pathname;
const DIST = new URL('../client/dist/', import.meta.url).pathname;

export const isPublished = () => existsSync(`${DEPLOY_DIR}index.html`);

/** Copia el juego compilado a la carpeta de Pages (sin tocar `servidor.json`). */
export function copyBuild() {
  if (!existsSync(`${DIST}index.html`)) throw new Error('No hay juego compilado: falta `npm run build`.');
  const server = existsSync(`${DEPLOY_DIR}servidor.json`) ? readFileSync(`${DEPLOY_DIR}servidor.json`) : null;
  rmSync(DEPLOY_DIR, { recursive: true, force: true });
  mkdirSync(DEPLOY_DIR, { recursive: true });
  cpSync(DIST, DEPLOY_DIR, { recursive: true });
  if (server) writeFileSync(`${DEPLOY_DIR}servidor.json`, server);
}

export function writeServer(url) {
  mkdirSync(DEPLOY_DIR, { recursive: true });
  writeFileSync(`${DEPLOY_DIR}servidor.json`, JSON.stringify({ url, updatedAt: new Date().toISOString() }));
}

export function deploy() {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['--yes', 'wrangler@4', 'pages', 'deploy', DEPLOY_DIR, '--project-name', PROJECT, '--branch', 'main', '--commit-dirty=true'], {
      stdio: 'inherit',
    });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`wrangler terminó con ${code}`))));
  });
}
