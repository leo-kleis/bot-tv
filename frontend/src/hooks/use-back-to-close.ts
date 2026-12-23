import { useEffect, useEffectEvent } from 'react';

import { addBackLayer } from '@/lib/back-layers';

/**
 * Mientras `open` sea verdadero, el botón atrás llama a `onClose` en vez de cambiar de vista. Con
 * `locked` no hace ninguna de las dos cosas.
 */
export function useBackToClose(open: boolean, onClose: () => void, locked = false): void {
  const close = useEffectEvent(onClose);
  const canClose = useEffectEvent(() => !locked);
  useEffect(
    () =>
      open
        ? addBackLayer(
            () => close(),
            () => canClose()
          )
        : undefined,
    [open]
  );
}
