import { useQuery } from '@tanstack/react-query';
import { MessagesSquare } from 'lucide-react';
import { type ReactNode, Suspense, useCallback, useState } from 'react';

import { type EmoteMap, emotesQuery } from '@/api/emotes';
import { MessageList } from '@/components/message-list';
import { EmptyState } from '@/components/view-states';
import type { ChatEntry, ChatMessage } from '@/live';

import { EventLine } from './event-line';
import { type MenuRequest, MessageRow } from './message-row';

const NO_EMOTES: EmoteMap = new Map();

function isMessage(entry: ChatEntry): boolean {
  return entry.kind === 'message';
}

function isSameAuthor(entry: ChatMessage, previous: ChatEntry | undefined): boolean {
  return previous?.kind === 'message' && !!entry.user_id && previous.user_id === entry.user_id;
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

/** Mensajes y eventos de un canal de Twitch, con sus emotes y el menú de cada mensaje. */
export function MessageFeed({
  entries,
  channelId,
  pictureOf,
  intro,
  onOpenProfile,
  renderMenu,
}: MessageFeedProps) {
  const { data: emotes = NO_EMOTES } = useQuery(emotesQuery(channelId));

  // El último menú pedido sigue montado mientras se cierra con su animación.
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const openMenu = useCallback((request: MenuRequest) => {
    setMenu(request);
    setIsMenuOpen(true);
  }, []);

  return (
    <MessageList
      label="Mensajes del chat"
      items={entries}
      canFocus={isMessage}
      intro={intro}
      empty={<EmptyState icon={MessagesSquare}>Esperando mensajes...</EmptyState>}
      renderRow={(entry, { previous, isTabStop }) =>
        entry.kind === 'line' ? (
          <EventLine line={entry} />
        ) : (
          <MessageRow
            message={entry}
            isContinuation={isSameAuthor(entry, previous)}
            isTabStop={isTabStop}
            emotes={emotes}
            pictureOf={pictureOf}
            onOpenProfile={onOpenProfile}
            onOpenMenu={openMenu}
          />
        )
      }
    >
      {menu && (
        <Suspense fallback={null}>
          {renderMenu({ request: menu, open: isMenuOpen, onClose: () => setIsMenuOpen(false) })}
        </Suspense>
      )}
    </MessageList>
  );
}
