import { useMutation } from '@tanstack/react-query';
import { Trash2, UserCog } from 'lucide-react';

import { deleteChatMessage } from '@/api/chat';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { type ChatMessage, notify } from '@/live';

import { MenuShell } from './menu-shell';
import type { MenuProps } from './message-feed';

/** Acciones de un mensaje del canal propio. */
export function MessageMenu({
  onOpenProfile,
  ...menu
}: MenuProps & { onOpenProfile: (message: ChatMessage) => void }) {
  const { message, origin } = menu.request;
  const remove = useMutation({
    mutationFn: deleteChatMessage,
    onSuccess: () => notify.moderation('Mensaje eliminado de Twitch.'),
    onError: error => notify.error(error.message),
  });

  return (
    <MenuShell {...menu}>
      <DropdownMenuItem
        onSelect={() => {
          origin.focus({ preventScroll: true });
          onOpenProfile(message);
        }}
      >
        <UserCog aria-hidden="true" />
        Ver perfil de {message.display_name || message.username}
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
    </MenuShell>
  );
}
