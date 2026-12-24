import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { sendToChannel } from '@/api/channels';
import { Composer } from '@/components/composer';
import { notify } from '@/live';

import { LengthCounter, MAX_MESSAGE_LENGTH } from './length-counter';

/** Escribe en un canal ajeno, con la cuenta con que se entró. */
export function VisitComposer({
  channelId,
  channelName,
  sender,
}: {
  channelId: string;
  channelName: string;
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
      label={`Escribe un mensaje en el chat de ${channelName}`}
      placeholder={`En ${channelName}, como ${sender}`}
      sendLabel="Enviar mensaje"
      maxLength={MAX_MESSAGE_LENGTH}
      busy={send.isPending}
      canSend={text.trim() !== ''}
      counter={<LengthCounter length={text.length} />}
    />
  );
}
