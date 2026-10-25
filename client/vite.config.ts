import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dancePosePlugin } from './scripts/dancePosePlugin.mjs';

export default defineConfig({
  // dancePosePlugin: el editor de poses del baile guarda desde el navegador (solo en desarrollo).
  plugins: [react(), dancePosePlugin()],
  // Lógica pura compartida con el servidor: simulación, baile, mapa y protocolo.
  resolve: { alias: { '@shared': new URL('../shared/src', import.meta.url).pathname } },
  server: {
    port: 5199,
    strictPort: true,
    host: true,
    // shared está fuera de la raíz de este proyecto.
    fs: { allow: ['.', '../shared'] },
  },
  // Los módulos de three/examples se preempaquetan junto con three para no cargar dos copias.
  optimizeDeps: {
    include: ['three', 'three/examples/jsm/utils/SkeletonUtils.js', 'three/examples/jsm/utils/BufferGeometryUtils.js'],
  },
});
