import { useRef } from 'react';

type FocusHandler = (event: Event) => void;

/**
 * Al cerrar una ventana, el foco vuelve a lo que lo tenía al abrirla. Radix solo lo devuelve a su
 * propio `Trigger`, y aquí las ventanas se abren desde el estado de cada vista.
 */
export function useReturnFocus(
  onOpenAutoFocus: FocusHandler | undefined,
  onCloseAutoFocus: FocusHandler | undefined
): { onOpenAutoFocus: FocusHandler; onCloseAutoFocus: FocusHandler } {
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus(event) {
      opener.current = document.activeElement;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus(event) {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) return;
      event.preventDefault();
      const target = opener.current;
      // También SVG: las barras de los gráficos abren paneles.
      if ((target instanceof HTMLElement || target instanceof SVGElement) && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    },
  };
}
