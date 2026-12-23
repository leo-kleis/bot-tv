import { useSyncExternalStore } from 'react';

/** Los cuatro tamaños de design/rules.md. Son los mismos de las variantes de styles/index.css. */
export type Screen = 'phone' | 'tablet' | 'desktop' | 'short';

const QUERIES: readonly (readonly [Screen, MediaQueryList])[] = [
  ['short', window.matchMedia('(max-height: 480px)')],
  ['phone', window.matchMedia('(max-width: 600px) and (min-height: 481px)')],
  ['desktop', window.matchMedia('(min-width: 1025px) and (min-height: 481px)')],
];

function subscribe(listener: () => void): () => void {
  QUERIES.forEach(([, query]) => query.addEventListener('change', listener));
  return () => QUERIES.forEach(([, query]) => query.removeEventListener('change', listener));
}

function currentScreen(): Screen {
  return QUERIES.find(([, query]) => query.matches)?.[0] ?? 'tablet';
}

/** Tamaño actual, para lo que cambia de comportamiento. Si solo cambia el estilo, usa la variante. */
export function useScreen(): Screen {
  return useSyncExternalStore(subscribe, currentScreen);
}
