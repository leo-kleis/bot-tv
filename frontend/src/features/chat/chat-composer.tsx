import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { Composer } from '@/components/composer';
import { notify } from '@/live';

/** Lo más que Twitch admite en un mensaje. */
const MAX_MESSAGE_LENGTH = 500;

interface ChatComposerProps {
  /** Nombre del campo: a qué chat se escribe. */
  label: string;
  placeholder: string;
  /** El círculo de antes del texto. */
  leading: ReactNode;
  /** Falso mientras no se sabe con qué cuenta. */
  canSend?: boolean;
  onSend: (text: string) => Promise<unknown>;
}

/** Escribe en un chat de Twitch. Si no se pudo enviar, el texto queda para intentarlo de nuevo. */
export function ChatComposer({
  label,
  placeholder,
  leading,
  canSend = true,
  onSend,
}: ChatComposerProps) {
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: (message: string) => onSend(message),
    onSuccess: () => setText(''),
    onError: error => notify.error(`No se pudo enviar: ${error.message}`),
  });

  return (
    <Composer
      value={text}
      onValueChange={setText}
      onSubmit={() => send.mutate(text)}
      label={label}
      placeholder={placeholder}
      sendLabel="Enviar mensaje"
      maxLength={MAX_MESSAGE_LENGTH}
      busy={send.isPending}
      canSend={canSend && text.trim() !== ''}
      leading={leading}
    />
  );
}
