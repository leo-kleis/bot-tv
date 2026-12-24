import { useEffect, useEffectEvent } from 'react';

/** Cuando deja de verse un botón que tenía el foco, lo lleva a otro lugar en vez de perderlo. */
export function useRescueFocus(isShown: boolean, findTarget: () => HTMLElement | null): void {
  const rescue = useEffectEvent(() => {
    if (document.activeElement === document.body) findTarget()?.focus();
  });
  useEffect(() => {
    if (!isShown) return undefined;
    // La limpieza corre cuando el botón ya salió de la página.
    return () => rescue();
  }, [isShown]);
}
