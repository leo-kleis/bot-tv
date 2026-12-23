import { PATHS } from '@/lib/paths';

const EXIT_STATE = { isExit: true } as const;

export function isExitEntry(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'isExit' in state;
}

/**
 * Deja una entrada antes de la primera vista, con la forma que usa React Router (`usr`, `key`,
 * `idx`). Al retroceder hasta ella, la app pregunta si se quiere salir. Se llama antes de crear el
 * router y solo actúa al abrir la app: al recargar, la entrada ya existe.
 */
export function addExitEntry(): void {
  if (window.history.state !== null) return;
  // "/" solo redirige a la primera vista: la redirección reemplazaría la entrada de salida.
  const { pathname, search } = window.location;
  const path = pathname === '/' ? PATHS.chat : pathname;
  window.history.replaceState({ usr: EXIT_STATE, key: 'exit', idx: 0 }, '', path);
  window.history.pushState({ usr: null, key: 'start', idx: 1 }, '', path + search);
}
