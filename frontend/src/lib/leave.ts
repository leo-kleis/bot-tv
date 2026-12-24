import { ENTRY_PATHS, PATHS, SETTINGS_PATHS } from './paths';

const SIGN_IN = ENTRY_PATHS.signIn;
/** Los mismos nombres que usa el servidor (gate.py). */
export const RETURN_PARAM = 'volver';
export const EXPIRED_PARAM = 'vencida';

/** Una vista de la app a la que volver. Cualquier otra cosa, el inicio: nunca otro sitio. */
export function safeReturnPath(path: string | null): string {
  const views: readonly string[] = [
    ...Object.values(PATHS),
    ...Object.values(SETTINGS_PATHS),
    ENTRY_PATHS.install,
  ];
  return path !== null && views.includes(path) ? path : '/';
}

/**
 * Va a otra página cargándola de nuevo: nada de una cuenta queda en la memoria de la siguiente. La
 * página se vacía antes, porque el navegador la guarda tal como está para el botón atrás.
 */
export function leaveTo(url: string): void {
  document.body.replaceChildren();
  window.location.replace(url);
}

let isLeaving = false;

/** La sesión terminó: a la entrada, que después devuelve a la vista abierta. */
export function endSession(): void {
  // Varias consultas a la vez pueden enterarse del mismo cierre.
  if (isLeaving) return;
  isLeaving = true;
  const path = safeReturnPath(window.location.pathname);
  const query = new URLSearchParams({ [EXPIRED_PARAM]: '1' });
  if (path !== '/') query.set(RETURN_PARAM, path);
  leaveTo(`${SIGN_IN}?${query}`);
}

/** Al volver con el botón atrás a una página ya abandonada, se pide de nuevo al servidor. */
export function reloadWhenRestored(isStale: () => boolean): void {
  window.addEventListener('pageshow', event => {
    if (event.persisted && isStale()) window.location.reload();
  });
}
