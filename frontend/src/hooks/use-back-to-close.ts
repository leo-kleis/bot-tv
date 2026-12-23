import { useEffect, useEffectEvent } from 'react';

import { addBackLayer } from '@/lib/back-layers';

/** Mientras `open` sea verdadero, el botón atrás llama a `onClose` en vez de cambiar de vista. */
export function useBackToClose(open: boolean, onClose: () => void): void {
  const close = useEffectEvent(onClose);
  useEffect(() => (open ? addBackLayer(() => close()) : undefined), [open]);
}
