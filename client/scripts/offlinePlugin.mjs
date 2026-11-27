import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Lo que no hace falta en el teléfono: los archivos de trabajo de los modelos.
const SKIP = [/\.blend$/, /_orig\./, /^sw\.js$/];

/**
 * Al compilar, escribe dist/sw.js (desde sw-template.js) con todo lo que el teléfono tiene que guardar, cada archivo con
 * su huella (así una versión nueva baja solo lo que cambió), y una versión que cambia si cambia cualquier archivo.
 */
export function offlinePlugin() {
  let outDir = 'dist';
  return {
    name: 'mlp-offline',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir.startsWith('/') ? config.build.outDir : join(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = [];
      const walk = (dir) => {
        for (const name of readdirSync(dir)) {
          const path = join(dir, name);
          if (statSync(path).isDirectory()) walk(path);
          else {
            const file = relative(outDir, path).split(sep).join('/');
            if (!SKIP.some((pattern) => pattern.test(file))) files.push(file);
          }
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha1');
      const list = {};
      for (const file of files) {
        const data = readFileSync(join(outDir, file));
        hash.update(file).update(data);
        list[`/${file}`] = createHash('sha1').update(data).digest('hex').slice(0, 10);
      }
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync(new URL('../sw-template.js', import.meta.url), 'utf8');
      writeFileSync(join(outDir, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(list)));
      console.log(`sw.js: versión ${version}, ${files.length} archivos`);
    },
  };
}
