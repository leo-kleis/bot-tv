import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { type ChatAccount, sendChatMessage } from '@/api/chat';
import { Composer } from '@/components/composer';
import { SelectField } from '@/components/select-field';
import { UserAvatar } from '@/components/user-avatar';
import { notify } from '@/live';

import { LengthCounter, MAX_MESSAGE_LENGTH } from './length-counter';

function SenderPicker({
  accounts,
  sender,
  onSenderChange,
}: {
  accounts: readonly ChatAccount[];
  sender: ChatAccount | undefined;
  onSenderChange: (accountId: string) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 self-center after:h-5 after:w-px after:bg-border">
      <SelectField
        label={sender ? `Enviar como ${sender.username}. Cambiar cuenta` : 'Elegir cuenta'}
        options={accounts.map(account => ({
          value: account.user_id,
          label: `${account.username} (${account.type === 'bot' ? 'Bot' : 'Broadcaster'})`,
        }))}
        value={sender?.user_id ?? ''}
        onValueChange={onSenderChange}
        disabled={accounts.length === 0}
        className="size-9 justify-center rounded-sm border-transparent bg-transparent p-0 shadow-none hover:bg-accent data-[size=default]:h-9 data-open:bg-accent phone:size-11 phone:data-[size=default]:h-11"
        trigger={
          <UserAvatar
            userId={sender?.user_id}
            name={sender?.username ?? ''}
            color={sender?.type === 'bot' ? 'var(--role-bot)' : 'var(--highlight)'}
            className="size-7 text-body-sm phone:text-body-sm short:size-7 short:text-body-sm"
          />
        }
      />
    </div>
  );
}

interface ChatComposerProps {
  accounts: readonly ChatAccount[];
  /** Cuenta que se usa mientras no se elige otra. */
  defaultSender: ChatAccount | undefined;
}

/** Escribe en el chat de Twitch como el streamer o como el bot. */
export function ChatComposer({ accounts, defaultSender }: ChatComposerProps) {
  const [text, setText] = useState('');
  const [senderId, setSenderId] = useState<string | null>(null);
  const sender = accounts.find(account => account.user_id === senderId) ?? defaultSender;

  const send = useMutation({
    mutationFn: sendChatMessage,
    onSuccess: () => setText(''),
    onError: error => notify.error(`No se pudo enviar: ${error.message}`),
  });

  return (
    <Composer
      value={text}
      onValueChange={setText}
      onSubmit={() => {
        if (sender) send.mutate({ senderId: sender.user_id, message: text });
      }}
      label="Escribe un mensaje al chat"
      placeholder={sender ? `Mensaje como ${sender.username}` : 'Mensaje al chat'}
      sendLabel="Enviar mensaje"
      maxLength={MAX_MESSAGE_LENGTH}
      busy={send.isPending}
      canSend={text.trim() !== '' && sender !== undefined}
      leading={<SenderPicker accounts={accounts} sender={sender} onSenderChange={setSenderId} />}
      counter={<LengthCounter length={text.length} />}
    />
  );
}
