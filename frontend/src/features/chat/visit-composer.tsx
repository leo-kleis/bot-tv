import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { sendToChannel } from '@/api/channels';
import { Composer } from '@/components/composer';
import { notify } from '@/live';

import { LengthCounter, MAX_MESSAGE_LENGTH } from './length-counter';
import { SenderAvatar, SenderSlot } from './sender-slot';

/** Escribe en un canal ajeno, con la cuenta con que se entró. */
export function VisitComposer({
  channelId,
  channelName,
  senderId,
  sender,
}: {
  channelId: string;
  channelName: string;
  senderId: string;
  sender: string;
}) {
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: sendToChannel,
    onSuccess: () => setText(''),
    onError: error => notify.error(error.message),
  });
  return (
    <Composer
      value={text}
      onValueChange={setText}
      onSubmit={() => send.mutate({ channelId, message: text })}
      label={`Escribe un mensaje en el chat de ${channelName}, como ${sender}`}
      placeholder={`En ${channelName}`}
      sendLabel="Enviar mensaje"
      maxLength={MAX_MESSAGE_LENGTH}
      busy={send.isPending}
      canSend={text.trim() !== ''}
      leading={
        <SenderSlot>
          {/* Del tamaño del selector del canal propio, sin serlo: aquí no hay qué elegir. */}
          <span className="grid size-9 place-items-center phone:size-11">
            <SenderAvatar userId={senderId} name={sender} color="var(--highlight)" />
          </span>
        </SenderSlot>
      }
      counter={<LengthCounter length={text.length} />}
    />
  );
}
