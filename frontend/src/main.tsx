import './styles/index.css';

import { isEntryPath } from '@/lib/paths';
import { startTextSize } from '@/lib/storage';

startTextSize();

const root = document.getElementById('root');
if (root) {
  // Dos programas distintos: quien no ha entrado no descarga la app, y nada pasa de uno al otro.
  const load = isEntryPath(window.location.pathname)
    ? import('@/app/entry')
    : import('@/app/inside');
  void load.then(({ start }) => start(root));
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('No se pudo registrar el Service Worker', error);
    });
  });
}
