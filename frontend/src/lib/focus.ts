/**
 * Al abrir una ventana, el foco va a su primer campo y no al botón de cerrar. Va en
 * `onOpenAutoFocus` y no como `autoFocus`, que se adelanta y hace olvidar a qué botón volver.
 */
export function focusFirstField(event: Event): void {
  const field =
    event.target instanceof HTMLElement
      ? event.target.querySelector<HTMLInputElement>('input:not([readonly])')
      : null;
  if (!field) return;
  event.preventDefault();
  field.focus();
}
