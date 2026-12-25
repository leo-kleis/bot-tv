import { useState } from 'react';

import { type ChatAccount, sendChatMessage } from '@/api/chat';
import { ComposerSlot } from '@/components/composer-slot';

import { ChatComposer } from './chat-composer';

interface OwnComposerProps {
  accounts: readonly ChatAccount[];
  /** Cuenta que se usa mientras no se elige otra. */
  defaultSender: ChatAccount | undefined;
}

/** Escribe en el canal propio, como el streamer o como el bot. */
export function OwnComposer({ accounts, defaultSender }: OwnComposerProps) {
  const [senderId, setSenderId] = useState<string | null>(null);
  const sender = accounts.find(account => account.user_id === senderId) ?? defaultSender;

  return (
    <ChatComposer
      label="Escribe un mensaje al chat"
      placeholder={sender ? `Mensaje como ${sender.username}` : 'Mensaje al chat'}
      canSend={sender !== undefined}
      onSend={message => sendChatMessage({ senderId: sender?.user_id ?? '', message })}
      leading={
        <ComposerSlot
          userId={sender?.user_id}
          name={sender?.username ?? ''}
          color={sender?.type === 'bot' ? 'var(--role-bot)' : undefined}
          choice={{
            label: sender ? `Enviar como ${sender.username}. Cambiar cuenta` : 'Elegir cuenta',
            options: accounts.map(account => ({
              value: account.user_id,
              label: `${account.username} (${account.type === 'bot' ? 'Bot' : 'Streamer'})`,
            })),
            value: sender?.user_id ?? '',
            onValueChange: setSenderId,
          }}
        />
      }
    />
  );
}
