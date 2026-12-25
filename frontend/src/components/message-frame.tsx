import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/** El nombre de quien escribe, y en más chico lo que lo acompaña. */
export function AuthorName({
  className,
  extra,
  extraClassName,
  children,
}: {
  className?: string;
  /** El usuario, si se muestra un apodo; el modelo, en el agente. */
  extra?: ReactNode;
  extraClassName?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn('block min-w-0 truncate font-bold', className)}>
      {children}
      {extra && (
        <span className={cn('ml-1.5 text-[max(11px,0.8em)] font-normal', extraClassName)}>
          {extra}
        </span>
      )}
    </span>
  );
}

interface MessageFrameProps {
  /** Con él, `MessageList` sabe qué mensaje tiene el foco. */
  uid: string;
  /** Nombre del mensaje para lectores de pantalla. */
  label: string;
  /** Sin hora mientras se escribe. */
  timestamp?: string;
  /** Si Tab entra por este mensaje. Sin esto, ni Tab ni las flechas llegan a él. */
  isTabStop?: boolean;
  /** Sin autor, sigue a otro mensaje de la misma persona: va sin foto ni nombre. */
  author?: { photo: ReactNode; name: ReactNode };
  textClassName?: string;
  children: ReactNode;
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

/** Un mensaje: foto, nombre, hora y texto. Lo usan los dos chats y el agente. */
export function MessageFrame({
  uid,
  label,
  timestamp,
  isTabStop,
  author,
  textClassName,
  children,
  onContextMenu,
  onKeyDown,
}: MessageFrameProps) {
  const canFocus = isTabStop !== undefined;
  const row = {
    // `MessageList` recorre con las flechas lo que lleva este `data-slot`.
    'data-slot': canFocus ? 'message' : undefined,
    'data-uid': uid,
    role: 'article',
    'aria-label': label,
    tabIndex: canFocus ? (isTabStop ? 0 : -1) : undefined,
    onContextMenu,
    onKeyDown,
  } as const;
  const text = (
    <p className={cn('pt-0.5 wrap-anywhere text-soft-foreground', textClassName)}>{children}</p>
  );

  if (!author) {
    return (
      <div
        {...row}
        className="group/message relative animate-message-in py-0.5 pr-5 pl-15.5 -outline-offset-2 hover:bg-foreground/2 phone:py-px phone:pr-3.5 phone:pl-12.5 short:py-px short:pr-4 short:pl-12.5"
      >
        {timestamp && (
          <time
            dateTime={timestamp}
            className="pointer-events-none absolute top-1/2 left-5 w-9 -translate-y-1/2 text-right text-micro text-muted-foreground tabular-nums opacity-0 transition-opacity group-hover/message:opacity-100 group-focus-visible/message:opacity-100 phone:left-3.5 phone:w-8 short:left-4 short:w-7"
          >
            {formatTime(timestamp)}
          </time>
        )}
        {text}
      </div>
    );
  }
  return (
    <div
      {...row}
      className="mt-3 flex animate-message-in items-start gap-2.5 px-5 py-1 -outline-offset-2 first:mt-0 hover:bg-foreground/2 phone:mt-2 phone:gap-2 phone:px-3.5 phone:py-0.75 short:mt-1.5 short:gap-2 short:px-4 short:py-0.5"
    >
      {author.photo}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2 leading-[1.3]">
          {author.name}
          {timestamp && (
            <time
              dateTime={timestamp}
              className="ml-auto shrink-0 text-[max(11px,0.75em)] text-muted-foreground tabular-nums"
            >
              {formatTime(timestamp)}
            </time>
          )}
        </div>
        {text}
      </div>
    </div>
  );
}
