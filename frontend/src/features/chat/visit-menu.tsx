import { Ban, BrushCleaning, MessagesSquare, Trash2 } from 'lucide-react';

import type { Chatter } from '@/api/channels';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import type { ChatMessage } from '@/live';

import { MenuShell } from './menu-shell';
import type { MenuProps } from './message-feed';

/** Acciones de un mensaje en otro canal. Las de moderar, solo con ese rol. */
export function VisitMenu({
  canModerate,
  onSeeMessages,
  onDelete,
  onAsk,
  ...menu
}: MenuProps & {
  canModerate: boolean;
  onSeeMessages: (person: Chatter) => void;
  onDelete: (message: ChatMessage) => void;
  onAsk: (type: 'ban' | 'purge', person: Chatter) => void;
}) {
  const { message, origin } = menu.request;
  const name = message.display_name || message.username;
  return (
    <MenuShell {...menu}>
      <DropdownMenuItem
        onSelect={() => {
          origin.focus({ preventScroll: true });
          onSeeMessages(message);
        }}
      >
        <MessagesSquare aria-hidden="true" />
        Ver mensajes de {name}
      </DropdownMenuItem>
      {canModerate && (
        <>
          <DropdownMenuItem onSelect={() => onDelete(message)}>
            <Trash2 aria-hidden="true" />
            Borrar este mensaje
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAsk('purge', message)}>
            <BrushCleaning aria-hidden="true" />
            Purgar a {name}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => onAsk('ban', message)}>
            <Ban aria-hidden="true" />
            Banear a {name}
          </DropdownMenuItem>
        </>
      )}
    </MenuShell>
  );
}
