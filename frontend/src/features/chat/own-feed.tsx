import { lazy } from 'react';

import { useHideBots } from '@/lib/storage';
import { type ChatEntry, type ChatMessage, useLive } from '@/live';

import { MessageFeed } from './message-feed';

// Aparte: el chat se muestra sin esperar el código del menú.
const MessageMenu = lazy(async () => ({ default: (await import('./message-menu')).MessageMenu }));

function isBotMessage(entry: ChatEntry): boolean {
  return entry.kind === 'message' && (entry.is_bot || entry.role === 'Bot');
}

/** El chat del canal propio, con sus eventos. */
export function OwnFeed({
  channelId,
  onOpenProfile,
}: {
  channelId: string;
  onOpenProfile: (message: ChatMessage) => void;
}) {
  const entries = useLive(state => state.chatMessages);
  const [hideBots] = useHideBots();
  return (
    <MessageFeed
      entries={hideBots ? entries.filter(entry => !isBotMessage(entry)) : entries}
      channelId={channelId}
      onOpenProfile={onOpenProfile}
      renderMenu={menu => <MessageMenu {...menu} onOpenProfile={onOpenProfile} />}
    />
  );
}
