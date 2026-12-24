import type { ReactNode } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useBackToClose } from '@/hooks/use-back-to-close';

import type { MenuProps } from './message-feed';

/** El menú de un mensaje, en el punto donde se pidió. */
export function MenuShell({
  request: { message, x, y, origin },
  open,
  onClose,
  children,
}: MenuProps & { children: ReactNode }) {
  function close(): void {
    // El menú no tiene un botón propio al cual volver: el foco vuelve al mensaje.
    if (origin.isConnected) origin.focus({ preventScroll: true });
    onClose();
  }
  useBackToClose(open, close);

  return (
    <DropdownMenu open={open} onOpenChange={isOpen => !isOpen && close()}>
      <DropdownMenuTrigger asChild>
        <span
          aria-label={`Acciones del mensaje de ${message.display_name || message.username}`}
          className="pointer-events-none fixed size-0"
          style={{ left: x, top: y }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent sideOffset={0} collisionPadding={8} className="w-auto min-w-47.5">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
