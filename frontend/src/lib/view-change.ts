/** Si la vista nueva tarda más que esto en estar lista, el cambio sigue sin esperarla. */
const MAX_WAIT_MS = 400;

const waiting = new Set<() => void>();
let queued = 0;

/** Hay un cambio pedido que todavía no empieza: la dirección aún es la de la vista anterior. */
export function isViewChangeQueued(): boolean {
  return queued > 0;
}

/** La vista nueva ya está en la página. Lo avisa el marco de la app. */
export function announceViewShown(): void {
  for (const finish of waiting) finish();
  waiting.clear();
}

/**
 * Cambia de vista con la anterior oscureciéndose. No se usa `viewTransition` del enrutador, que
 * pierde un cambio si llega mientras termina el anterior, ni `<ViewTransition>` de React, que ignora
 * los clics mientras prepara el suyo: aquí el enrutador navega como siempre y solo se anima encima.
 */
export function changeView(navigate: () => void): void {
  if (!('startViewTransition' in document)) {
    navigate();
    return;
  }
  queued += 1;
  const transition = document.startViewTransition(
    () =>
      new Promise<void>(resolve => {
        queued -= 1;
        waiting.add(resolve);
        window.setTimeout(resolve, MAX_WAIT_MS);
        navigate();
      })
  );
  // Se rechaza cuando otro cambio lo interrumpe: no es un error.
  transition.ready.catch(() => undefined);
}
