/** Marca el lugar de los avisos: `<div {...toastAreaProps}>`. */
export const toastAreaProps = { 'data-toast-area': '' } as const;

/** Cerrar un aviso que está sobre un panel o ventana no debe cerrar el panel. */
export function keepOpenOnToast(event: Event): void {
  // Radix avisa del toque original dentro de su propio evento.
  const original = event instanceof CustomEvent ? (event.detail as unknown) : null;
  const target =
    typeof original === 'object' && original !== null && 'originalEvent' in original
      ? (original.originalEvent as Event).target
      : event.target;
  if (target instanceof Element && target.closest('[data-toast-area]')) event.preventDefault();
}
