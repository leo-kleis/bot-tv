import { type KeyboardEvent, memo, type MouseEvent } from 'react';

import type { EmoteMap } from '@/api/emotes';
import { UserAvatar } from '@/components/user-avatar';
import { RoleIcons } from '@/components/user-roles';
import { formatTime, readableColor } from '@/lib/format';
import { getChatRoles } from '@/lib/roles';
import { cn } from '@/lib/utils';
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

  const rowProps = {
    'data-slot': 'message',
    'data-uid': message.uid,
    role: 'article',
    'aria-label': `Mensaje de ${name}`,
    tabIndex: isTabStop ? 0 : -1,
    onContextMenu(event: MouseEvent<HTMLElement>) {
      event.preventDefault();
      const { clientX: x, clientY: y, currentTarget: origin } = event;
      onOpenMenu({ message, x, y, origin });
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
      event.preventDefault();
      const origin = event.currentTarget;
      const box = origin.getBoundingClientRect();
      onOpenMenu({ message, x: box.left + KEYBOARD_MENU_OFFSET_PX, y: box.bottom, origin });
    },
  } as const;
  const text = (
    <p
      className={cn(
        'pt-0.5 wrap-anywhere text-soft-foreground',
        message.is_bot && 'font-light text-muted-foreground italic'
      )}
    >
      <MessageText message={message} emotes={emotes} />
    </p>
  );

  if (isContinuation) {
    return (
      <div
        {...rowProps}
        className="group/message relative animate-message-in py-0.5 pr-5 pl-15.5 -outline-offset-2 hover:bg-foreground/2 phone:py-px phone:pr-3.5 phone:pl-12.5 short:py-px short:pr-4 short:pl-12.5"
      >
        <time
          dateTime={message.timestamp}
          className="pointer-events-none absolute top-1/2 left-5 w-9 -translate-y-1/2 text-right text-micro text-muted-foreground tabular-nums opacity-0 transition-opacity group-hover/message:opacity-100 group-focus-visible/message:opacity-100 phone:left-3.5 phone:w-8 short:left-4 short:w-7"
        >
          {formatTime(message.timestamp)}
        </time>
        {text}
      </div>
    );
  }

  // Fuera del orden de Tab: con teclado, el perfil se abre desde el menú del mensaje.
  const profileButton = {
    type: 'button',
    tabIndex: -1,
    'aria-label': `Ver perfil de ${name}`,
    onClick: () => onOpenProfile(message),
  } as const;
  return (
    <div
      {...rowProps}
      className="mt-3 flex animate-message-in items-start gap-2.5 px-5 py-1 -outline-offset-2 first:mt-0 hover:bg-foreground/2 phone:mt-2 phone:gap-2 phone:px-3.5 phone:py-0.75 short:mt-1.5 short:gap-2 short:px-4 short:py-0.5"
    >
      <button {...profileButton} className="shrink-0 rounded-full">
        <UserAvatar
          userId={message.user_id}
          picture={message.user_id ? pictureOf?.(message.user_id) : null}
          name={name}
          color={color}
        />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2 leading-[1.3]">
          <RoleIcons roles={getChatRoles(message)} />
          <button
            {...profileButton}
            className="min-w-0 truncate rounded-[3px] font-bold"
            style={{ color }}
          >
            {message.nickname || message.display_name}
            {message.nickname && (
              <span className="ml-1.5 text-[max(11px,0.8em)] font-normal opacity-80">
                {message.display_name}
              </span>
            )}
          </button>
          <time
            dateTime={message.timestamp}
            className="ml-auto shrink-0 text-[max(11px,0.75em)] text-muted-foreground tabular-nums"
          >
            {formatTime(message.timestamp)}
          </time>
        </div>
        {text}
      </div>
    </div>
  );
});
