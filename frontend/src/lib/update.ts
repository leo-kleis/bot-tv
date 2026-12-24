import type { QueryClient } from '@tanstack/react-query';

const CHECK_MS = 2000;
/** Campos donde se escribe. Los demás (casillas, deslizadores) no pierden nada al recargar. */
const TEXT_FIELDS =
  'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=hidden], [readonly])';
const WINDOWS = '[role=dialog], [role=alertdialog]';

/** Si recargar ahora perdería algo: un texto, una ventana abierta o un cambio en curso. */
function isBusy(queryClient: QueryClient): boolean {
  if (queryClient.isMutating() > 0 || document.querySelector(WINDOWS)) return true;
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TEXT_FIELDS);
  return [...fields].some(field => field.value !== '');
}

let isWaiting = false;

/**
 * El servidor ya entrega otra versión de la app: recarga la página, que conserva la vista abierta.
 * Si se perdería algo, avisa con `onWait` y espera a que se pueda.
 */
export function reloadForUpdate(queryClient: QueryClient, onWait: () => void): void {
  if (isWaiting) return;
  if (!isBusy(queryClient)) {
    window.location.reload();
    return;
  }
  isWaiting = true;
  onWait();
  window.setInterval(() => {
    if (!isBusy(queryClient)) window.location.reload();
  }, CHECK_MS);
}
