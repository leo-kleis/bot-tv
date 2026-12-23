import { useQuery } from '@tanstack/react-query';
import { ArrowDown, MessagesSquare } from 'lucide-react';
import { type KeyboardEvent, lazy, Suspense, useCallback, useState } from 'react';

import { type EmoteMap, emotesQuery } from '@/api/emotes';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/view-states';
import { useHideBots } from '@/lib/storage';
import { type ChatEntry, type ChatMessage, useLive } from '@/live';

import { EventLine } from './event-line';
import { type MenuRequest, MessageRow } from './message-row';
import { useFollowEnd } from './use-follow-end';

// Aparte: el chat se muestra sin esperar el código del menú.
const MessageMenu = lazy(async () => ({ default: (await import('./message-menu')).MessageMenu }));

const NO_EMOTES: EmoteMap = new Map();

function isBotMessage(entry: ChatEntry): boolean {
  return entry.kind === 'message' && (entry.is_bot || entry.role === 'Bot');
}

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

interface MessageFeedProps {
  /** Canal del que se cargan los emotes. */
  channelId: string;
  onOpenProfile: (message: ChatMessage) => void;
}

/** Mensajes y eventos del canal, del más antiguo al más nuevo. */
export function MessageFeed({ channelId, onOpenProfile }: MessageFeedProps) {
  const allEntries = useLive(state => state.chatMessages);
  const [hideBots] = useHideBots();
  const entries = hideBots ? allEntries.filter(entry => !isBotMessage(entry)) : allEntries;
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
          <MessageMenu
            request={menu}
            open={isMenuOpen}
            onClose={() => setIsMenuOpen(false)}
            onOpenProfile={onOpenProfile}
          />
        </Suspense>
      )}
    </div>
  );
}
