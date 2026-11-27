import { poseLibraryPlugin } from './scripts/poseLibraryPlugin.mjs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dancePosePlugin } from './scripts/dancePosePlugin.mjs';
import { offlinePlugin } from './scripts/offlinePlugin.mjs';

export default defineConfig({
  // dancePosePlugin: el editor de poses del baile guarda desde el navegador (solo en desarrollo).
  plugins: [react(), dancePosePlugin(), poseLibraryPlugin(), offlinePlugin()],
  // Lógica pura compartida con el servidor: simulación, baile, mapa y protocolo.
  resolve: { alias: { '@shared': new URL('../shared/src', import.meta.url).pathname } },
  server: {
    // Otra copia del proyecto al lado elige su puerto con VITE_PORT.
    port: Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VITE_PORT) || 5199,
    strictPort: true,
    host: true,
    // shared está fuera de la raíz de este proyecto.
    fs: { allow: ['.', '../shared'] },
  },
  // Ella entra desde un iPhone 7: como mucho iOS 15 (Safari 15). Sin esto, Vite compila para navegadores más nuevos
  // y Safari 15 no entiende parte del código («Unexpected token»).
  build: { target: ['es2020', 'safari15'] },
  // Los módulos de three/examples se preempaquetan junto con three para no cargar dos copias.
  optimizeDeps: {
    include: ['three', 'three/examples/jsm/utils/SkeletonUtils.js', 'three/examples/jsm/utils/BufferGeometryUtils.js'],
  },
});
