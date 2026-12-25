import { useState } from 'react';

import { Composer } from '@/components/composer';
import { ComposerSlot } from '@/components/composer-slot';

import { useAgentChannel } from './use-agent-channel';

interface AgentComposerProps {
  isAsking: boolean;
  /** Falso si falta la clave de Gemini. */
  canAsk: boolean;
  /** `channelId`: el canal ajeno por el que se pregunta; null es el propio. */
  onAsk: (question: string, channelId: string | null) => void;
}

/** Pregunta al agente. El campo se vacía al preguntar, sin esperar la respuesta. */
export function AgentComposer({ isAsking, canAsk, onAsk }: AgentComposerProps) {
  const [text, setText] = useState('');
  const channel = useAgentChannel();
  const about = channel.chosen ? ` sobre ${channel.chosen.display_name}` : '';

  return (
    <Composer
      multiline
      maxRows={6}
      value={text}
      onValueChange={setText}
      onSubmit={() => {
        onAsk(text.trim(), channel.chosen?.channel_id ?? null);
        setText('');
      }}
      label={`Pregunta algo al agente${about}`}
      placeholder={about ? `Pregunta${about}...` : 'Pregunta algo al agente...'}
      sendLabel="Enviar mensaje al agente"
      busy={isAsking}
      canSend={canAsk && !channel.isOpening && text.trim() !== ''}
      leading={
        <ComposerSlot
          userId={channel.userId}
          picture={channel.picture}
          name={channel.name}
          choice={
            channel.options.length > 1
              ? {
                  label: `Preguntar sobre ${channel.name}. Cambiar canal`,
                  options: channel.options,
                  value: channel.value,
                  onValueChange: channel.choose,
                }
              : undefined
          }
        />
      }
    />
  );
}
