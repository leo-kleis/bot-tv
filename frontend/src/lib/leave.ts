import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import {
  ADMIN_PATHS,
  ANALYTICS_PATHS,
  CHAT_PATHS,
  COMMUNITY_PATHS,
  ENTRY_PATHS,
  PATHS,
  SETTINGS_PATHS,
} from './paths';
import { forgetReading } from './storage';

const SIGN_IN = ENTRY_PATHS.signIn;
/** Los mismos nombres que usa el servidor (gate.py). */
export const RETURN_PARAM = 'volver';
export const EXPIRED_PARAM = 'vencida';
export const DELETED_PARAM = 'borrada';

/** Una vista de la app a la que volver. Cualquier otra cosa, el inicio: nunca otro sitio. */
export function safeReturnPath(path: string | null): string {
  const views: readonly string[] = [
    ...Object.values(PATHS),
    CHAT_PATHS.other,
    COMMUNITY_PATHS.other,
    ANALYTICS_PATHS.other,
    ...Object.values(SETTINGS_PATHS),
    ...Object.values(ADMIN_PATHS),
    ENTRY_PATHS.install,
  ];
  return path !== null && views.includes(path) ? path : '/';
}

let mountedApp: Root | null = null;

/** Dibuja la app en la página, de la que después se retira con `leaveTo`. */
export function mountApp(container: HTMLElement, app: ReactNode): void {
  mountedApp = createRoot(container);
  mountedApp.render(app);
}

/**
 * Va a otra página cargándola de nuevo: nada de una cuenta queda en la memoria de la siguiente. La
 * página se vacía antes, porque el navegador la guarda tal como está para el botón atrás.
 */
export function leaveTo(url: string): void {
  document.body.hidden = true;
  window.location.replace(url);
  // Cuando React termine lo que esté dibujando: quitarle la página a la mitad lo hace fallar.
  queueMicrotask(() => {
    mountedApp?.unmount();
    mountedApp = null;
    document.body.replaceChildren();
  });
}

let isLeaving = false;

/** Al salir o borrar la cuenta, la sesión termina antes de saber cómo salió: esa página espera. */
export function expectSessionEnd(isExpected: boolean): void {
  isLeaving = isExpected;
}

/** La sesión terminó: a la entrada, que después devuelve a la vista abierta. */
export function endSession(): void {
  // Varias consultas a la vez pueden enterarse del mismo cierre.
  if (isLeaving) return;
  isLeaving = true;
  forgetReading();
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
