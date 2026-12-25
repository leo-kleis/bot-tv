import { useQuery } from '@tanstack/react-query';
import { ArrowDown, MessagesSquare } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, Suspense, useCallback, useState } from 'react';

import { type EmoteMap, emotesQuery } from '@/api/emotes';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/view-states';
import type { ChatEntry, ChatMessage } from '@/live';

import { EventLine } from './event-line';
import { type MenuRequest, MessageRow } from './message-row';
import { useFollowEnd } from './use-follow-end';

const NO_EMOTES: EmoteMap = new Map();

function isSameAuthor(entry: ChatMessage, previous: ChatEntry | undefined): boolean {
  return previous?.kind === 'message' && !!entry.user_id && previous.user_id === entry.user_id;
}

/** Con el foco en un mensaje, las flechas recorren los demás: el chat es una sola parada de Tab. */
function moveBetweenMessages(event: KeyboardEvent<HTMLDivElement>): void {
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-slot=message]')];
  const index = rows.findIndex(row => row === document.activeElement);
  if (index < 0) return;
  let target: HTMLElement | undefined;
  if (event.key === 'ArrowUp') target = rows[index - 1];
  else if (event.key === 'ArrowDown') target = rows[index + 1];
  else if (event.key === 'Home') target = rows[0];
  else if (event.key === 'End') target = rows.at(-1);
  else return;
  event.preventDefault();
  target?.focus();
}

export interface MenuProps {
  request: MenuRequest;
  open: boolean;
  onClose: () => void;
}

interface MessageFeedProps {
  entries: readonly ChatEntry[];
  /** Canal del que se cargan los emotes. */
  channelId: string;
  /** Dónde está la foto de cada persona, si no son del canal propio. */
  pictureOf?: (userId: string) => string;
  /** Antes del primer mensaje. */
  intro?: ReactNode;
  onOpenProfile: (message: ChatMessage) => void;
  /** Lo que se puede hacer con un mensaje. */
  renderMenu: (props: MenuProps) => ReactNode;
}

/** Mensajes y eventos de un canal, del más antiguo al más nuevo. */
export function MessageFeed({
  entries,
  channelId,
  pictureOf,
  intro,
  onOpenProfile,
  renderMenu,
}: MessageFeedProps) {
  const { data: emotes = NO_EMOTES } = useQuery(emotesQuery(channelId));
  const { scrollRef, onScroll, isAtEnd, goToEnd } = useFollowEnd(entries.at(-1));

  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const messages = entries.filter(entry => entry.kind === 'message');
  const tabStop = messages.some(message => message.uid === focusedUid)
    ? focusedUid
    : messages.at(-1)?.uid;

  // El último menú pedido sigue montado mientras se cierra con su animación.
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const openMenu = useCallback((request: MenuRequest) => {
    setMenu(request);
    setIsMenuOpen(true);
  }, []);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        role="log"
        aria-label="Mensajes del chat"
        aria-relevant="additions"
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto text-reading outline-none"
        onScroll={onScroll}
        onKeyDown={moveBetweenMessages}
        onFocus={event => {
          const row = event.target.closest<HTMLElement>('[data-slot=message]');
          if (row?.dataset.uid) setFocusedUid(row.dataset.uid);
        }}
      >
        <div className="min-h-full py-3 has-[>[data-slot=empty]]:h-full short:py-1.5">
          {intro}
          {entries.length === 0 && (
            <EmptyState icon={MessagesSquare}>Esperando mensajes...</EmptyState>
          )}
          {entries.map((entry, index) =>
            entry.kind === 'line' ? (
              <EventLine key={entry.uid} line={entry} />
            ) : (
              <MessageRow
                key={entry.uid}
                message={entry}
                isContinuation={isSameAuthor(entry, entries[index - 1])}
                isTabStop={entry.uid === tabStop}
                emotes={emotes}
                pictureOf={pictureOf}
                onOpenProfile={onOpenProfile}
                onOpenMenu={openMenu}
              />
            )
          )}
        </div>
      </div>

      {!isAtEnd && entries.length > 0 && (
        <Button
          size="sm"
          className="absolute bottom-4 left-1/2 min-h-9 -translate-x-1/2 rounded-sm px-4"
          onClick={() => {
            goToEnd();
            // El botón desaparece: el foco pasa a los mensajes.
            scrollRef.current?.focus({ preventScroll: true });
          }}
        >
          <ArrowDown aria-hidden="true" />
          Mensajes nuevos
        </Button>
      )}
      {menu && (
        <Suspense fallback={null}>
          {renderMenu({ request: menu, open: isMenuOpen, onClose: () => setIsMenuOpen(false) })}
        </Suspense>
      )}
    </div>
  );
}
