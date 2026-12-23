import { useMutation } from '@tanstack/react-query';
import { Trash2, UserCog } from 'lucide-react';

import { deleteChatMessage } from '@/api/chat';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { type ChatMessage, notify } from '@/live';

import type { MenuRequest } from './message-row';

interface MessageMenuProps {
  request: MenuRequest;
  open: boolean;
  onClose: () => void;
  onOpenProfile: (message: ChatMessage) => void;
}

/** Acciones de un mensaje, en el punto donde se pidieron. */
export function MessageMenu({ request, open, onClose, onOpenProfile }: MessageMenuProps) {
  const { message, x, y, origin } = request;
  const name = message.display_name || message.username;
  const remove = useMutation({
    mutationFn: deleteChatMessage,
    onSuccess: () => notify.moderation('Mensaje eliminado de Twitch.'),
    onError: error => notify.error(error.message),
  });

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
          aria-label={`Acciones del mensaje de ${name}`}
          className="pointer-events-none fixed size-0"
          style={{ left: x, top: y }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent sideOffset={0} collisionPadding={8} className="w-auto min-w-47.5">
        <DropdownMenuItem
          onSelect={() => {
            origin.focus({ preventScroll: true });
            onOpenProfile(message);
          }}
        >
          <UserCog aria-hidden="true" />
          Ver perfil de {name}
        </DropdownMenuItem>
        {message.id && (
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              if (message.id) remove.mutate({ username: message.username, messageId: message.id });
            }}
          >
            <Trash2 aria-hidden="true" />
            Eliminar este mensaje
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
