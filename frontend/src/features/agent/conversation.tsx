import { useQuery } from '@tanstack/react-query';
import { Bot } from 'lucide-react';
import { type ReactNode, type Ref, useMemo } from 'react';

import { sessionQuery } from '@/api/session';
import { AuthorName, MessageFrame } from '@/components/message-frame';
import { MessageList, type MessageListHandle } from '@/components/message-list';
import { Spinner } from '@/components/ui/spinner';
import { UserAvatar } from '@/components/user-avatar';
import { EmptyState } from '@/components/view-states';
import { type AgentConversation, useLive } from '@/live';

/** Lo escrito lleva saltos de línea, y la respuesta también. */
const KEEP_LINE_BREAKS = 'whitespace-pre-wrap';

type Row =
  | { kind: 'question'; uid: string; text: string; timestamp: string }
  | { kind: 'pending'; uid: string }
  | {
      kind: 'answer';
      uid: string;
      text: string;
      timestamp: string;
      model: string | null;
      channel: string | null;
    };

/** La espera y la respuesta son filas distintas: así la respuesta se anuncia al llegar. */
function toRows({
  uid,
  question,
  askedAt,
  response,
  model,
  channel,
  timestamp,
}: AgentConversation): readonly Row[] {
  return [
    { kind: 'question', uid: `${uid}-question`, text: question, timestamp: askedAt },
    response === null
      ? { kind: 'pending', uid: `${uid}-pending` }
      : { kind: 'answer', uid: `${uid}-answer`, text: response, timestamp, model, channel },
  ];
}

/** La espera desaparece al llegar la respuesta, y con ella se perdería el foco. */
function canFocus(row: Row): boolean {
  return row.kind !== 'pending';
}

/** Con el modelo que respondió y, si consultó otro canal, cuál. */
function agentAuthor(
  model: string | null,
  channel: string | null
): { photo: ReactNode; name: ReactNode } {
  const extra = [channel && `sobre ${channel}`, model].filter(Boolean).map(text => `· ${text}`);
  return {
    photo: <UserAvatar userId={null} icon={Bot} name="Agente" color="var(--role-bot)" />,
    name: (
      <AuthorName
        className="text-role-bot"
        extra={extra.join(' ')}
        extraClassName="text-muted-foreground"
      >
        Agente
      </AuthorName>
    ),
  };
}

/** Preguntas y respuestas, con la forma de los mensajes del chat. */
export function Conversation({ ref }: { ref: Ref<MessageListHandle> }) {
  const conversations = useLive(state => state.agentConversations);
  const rows = useMemo(() => conversations.flatMap(toRows), [conversations]);
  const { data: session } = useQuery(sessionQuery());
  const name = session?.account?.name ?? '';

  return (
    <MessageList
      ref={ref}
      label="Conversación con el agente"
      items={rows}
      canFocus={canFocus}
      isFocusable
      empty={<EmptyState icon={Bot}>Escribe un mensaje para consultar al agente</EmptyState>}
      renderRow={(row, { isTabStop }) => {
        switch (row.kind) {
          case 'question':
            return (
              <MessageFrame
                uid={row.uid}
                label={`Mensaje de ${name}`}
                timestamp={row.timestamp}
                isTabStop={isTabStop}
                author={{
                  photo: (
                    <UserAvatar userId={session?.twitch_id} name={name} color="var(--highlight)" />
                  ),
                  name: <AuthorName className="text-highlight">{name}</AuthorName>,
                }}
                textClassName={KEEP_LINE_BREAKS}
              >
                {row.text}
              </MessageFrame>
            );
          case 'pending':
            return (
              <MessageFrame
                uid={row.uid}
                label="Respuesta del agente"
                author={agentAuthor(null, null)}
                textClassName="flex items-center gap-2 text-muted-foreground italic"
              >
                <Spinner aria-hidden="true" className="text-ring" />
                Pensando...
              </MessageFrame>
            );
          case 'answer':
            return (
              <MessageFrame
                uid={row.uid}
                label="Respuesta del agente"
                timestamp={row.timestamp}
                isTabStop={isTabStop}
                author={agentAuthor(row.model, row.channel)}
                textClassName={KEEP_LINE_BREAKS}
              >
                {row.text}
              </MessageFrame>
            );
        }
      }}
    />
  );
}
