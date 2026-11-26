import { copyBuild, deploy } from './pages.mjs';

/**
 * Sube a Pages el juego compilado (`npm run build` antes). Pages transfiere solo lo que cambió, y el teléfono también
 * baja solo los archivos que cambiaron (ver client/sw-template.js). El enlace del servidor (`servidor.json`) se conserva.
 * Uso: npm run publicar
 */
copyBuild();
await deploy();
console.log('♡ Publicado en https://nuestra-casita-a65.pages.dev');
