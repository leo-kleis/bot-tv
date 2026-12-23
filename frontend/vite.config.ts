import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const ROOT = import.meta.dirname;
const REPOSITORY = path.resolve(ROOT, '..');
const OUTPUT = path.resolve(REPOSITORY, 'src/bot_tv/web/dist');
const BACKEND = '127.0.0.1:8080';
const VERSION_PLACEHOLDER = '__APP_VERSION__';

/**
 * Escribe la versión de package.json dentro de sw.js: sin ese cambio de contenido el navegador no
 * instala el Service Worker nuevo ni borra la caché de la versión anterior.
 */
function stampServiceWorker(): Plugin {
  return {
    name: 'stamp-service-worker',
    apply: 'build',
    closeBundle() {
      const manifest = readFileSync(path.join(REPOSITORY, 'package.json'), 'utf8');
      const { version } = JSON.parse(manifest) as { version: string };
      const worker = path.join(OUTPUT, 'sw.js');
      const source = readFileSync(worker, 'utf8');
      writeFileSync(worker, source.replaceAll(VERSION_PLACEHOLDER, version));
    },
  };
}

export default defineConfig(({ command }) => ({
  root: ROOT,
  // El servidor de Python publica la compilación bajo /static/; Vite en desarrollo, en la raíz.
  base: command === 'build' ? '/static/' : '/',
  plugins: [react(), tailwindcss(), stampServiceWorker()],
  resolve: { alias: { '@': path.resolve(ROOT, 'src') } },
  build: {
    outDir: OUTPUT,
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': { target: `http://${BACKEND}`, changeOrigin: true },
      '/ws': { target: `ws://${BACKEND}`, ws: true },
    },
  },
}));
