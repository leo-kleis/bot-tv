import { useState } from 'react';

import type { MessagesSelection } from './selection';

/** Los dos paneles laterales: cuál está abierto y la última selección de mensajes. */
export function usePanels() {
  const [selection, setSelection] = useState<MessagesSelection | null>(null);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [followersOpen, setFollowersOpen] = useState(false);

  return {
    selection,
    messagesOpen,
    followersOpen,
    openMessages: (next: MessagesSelection) => {
      setSelection(next);
      setMessagesOpen(true);
    },
    // La selección se queda: el panel la sigue mostrando mientras se cierra.
    closeMessages: () => setMessagesOpen(false),
    openFollowers: () => setFollowersOpen(true),
    closeFollowers: () => setFollowersOpen(false),
    closeAll: () => {
      setMessagesOpen(false);
      setFollowersOpen(false);
    },
  };
}
