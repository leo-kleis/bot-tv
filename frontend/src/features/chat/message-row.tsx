import { memo } from 'react';

import type { EmoteMap } from '@/api/emotes';
import { AuthorName, MessageFrame } from '@/components/message-frame';
import { UserAvatar } from '@/components/user-avatar';
import { RoleIcons } from '@/components/user-roles';
import { readableColor } from '@/lib/format';
import { getChatRoles } from '@/lib/roles';
import type { ChatMessage } from '@/live';

import { MessageText } from './message-text';

/** Dónde abrir el menú de un mensaje y a qué elemento devolver el foco. */
export interface MenuRequest {
  message: ChatMessage;
  x: number;
  y: number;
  origin: HTMLElement;
}

interface MessageRowProps {
  message: ChatMessage;
  /** Sigue a otro mensaje de la misma persona: va sin foto ni nombre. */
  isContinuation: boolean;
  isTabStop: boolean;
  emotes: EmoteMap;
  /** Dónde está la foto, si no es de alguien del canal propio. */
  pictureOf?: (userId: string) => string;
  onOpenProfile: (message: ChatMessage) => void;
  onOpenMenu: (request: MenuRequest) => void;
}

/** Con el teclado, el menú se abre bajo el nombre del mensaje. */
const KEYBOARD_MENU_OFFSET_PX = 48;

/** Un mensaje del chat. Con el botón derecho, o Enter al recorrerlos con el teclado, abre su menú. */
export const MessageRow = memo(function MessageRow({
  message,
  isContinuation,
  isTabStop,
  emotes,
  pictureOf,
  onOpenProfile,
  onOpenMenu,
}: MessageRowProps) {
  const color = readableColor(message.color_rgb);
  const name = message.display_name || message.username;
  // Fuera del orden de Tab: con teclado, el perfil se abre desde el menú del mensaje.
  const profileButton = {
    type: 'button',
    tabIndex: -1,
    'aria-label': `Ver perfil de ${name}`,
    onClick: () => onOpenProfile(message),
  } as const;

  return (
    <MessageFrame
      uid={message.uid}
      label={`Mensaje de ${name}`}
      timestamp={message.timestamp}
      isTabStop={isTabStop}
      author={
        isContinuation
          ? undefined
          : {
              photo: (
                <button {...profileButton} className="shrink-0 rounded-full">
                  <UserAvatar
                    userId={message.user_id}
                    picture={message.user_id ? pictureOf?.(message.user_id) : null}
                    name={name}
                    color={color}
                  />
                </button>
              ),
              name: (
                <>
                  <RoleIcons roles={getChatRoles(message)} />
                  <button {...profileButton} className="min-w-0 rounded-[3px]" style={{ color }}>
                    <AuthorName
                      extra={message.nickname && message.display_name}
                      extraClassName="opacity-80"
                    >
                      {message.nickname || message.display_name}
                    </AuthorName>
                  </button>
                </>
              ),
            }
      }
      textClassName={message.is_bot ? 'font-light text-muted-foreground italic' : undefined}
      onContextMenu={event => {
        event.preventDefault();
        const { clientX: x, clientY: y, currentTarget: origin } = event;
        onOpenMenu({ message, x, y, origin });
      }}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
        event.preventDefault();
        const origin = event.currentTarget;
        const box = origin.getBoundingClientRect();
        onOpenMenu({ message, x: box.left + KEYBOARD_MENU_OFFSET_PX, y: box.bottom, origin });
      }}
    >
      <MessageText message={message} emotes={emotes} />
    </MessageFrame>
  );
});
