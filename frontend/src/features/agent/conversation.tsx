import { Bot } from 'lucide-react';
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react';

import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/view-states';
import { formatTime } from '@/lib/format';
import { type AgentConversation, useLive } from '@/live';

const BUBBLE = 'px-3.5 py-2.5 wrap-anywhere shadow-sm short:px-2.5 short:py-1.5';

function Exchange({ exchange }: { exchange: AgentConversation }) {
  const { question, response, model, timestamp } = exchange;
  return (
    <div className="flex min-w-0 animate-message-in flex-col gap-2">
      <p
        className={`max-w-[85%] self-end rounded-[16px_16px_4px_16px] bg-primary whitespace-pre-wrap text-primary-foreground ${BUBBLE}`}
      >
        {question}
      </p>
      {response === null ? (
        <p
          className={`flex max-w-[90%] items-center gap-2 self-start rounded-[4px_16px_16px_16px] border bg-card text-muted-foreground italic ${BUBBLE}`}
        >
          <Spinner aria-hidden="true" className="text-ring" />
          Pensando...
        </p>
      ) : (
        <>
          <p
            className={`max-w-[90%] self-start rounded-[4px_16px_16px_16px] border bg-card whitespace-pre-wrap text-soft-foreground ${BUBBLE}`}
          >
            {response}
          </p>
          <p className="-mt-0.5 px-1.5 text-micro text-muted-foreground">
            {formatTime(timestamp)}
            {model && ` · ${model}`}
          </p>
        </>
      )}
    </div>
  );
}

/** Preguntas y respuestas, siempre con la última a la vista. */
export function Conversation({ ref }: { ref: Ref<HTMLDivElement> }) {
  const conversations = useLive(state => state.agentConversations);
  const feedRef = useRef<HTMLDivElement | null>(null);
  useImperativeHandle<HTMLDivElement | null, HTMLDivElement | null>(ref, () => feedRef.current);

  useEffect(() => {
    const feed = feedRef.current;
    if (feed) feed.scrollTop = feed.scrollHeight;
  }, [conversations]);

  return (
    // `tabIndex`: sin nada enfocable dentro, es la forma de desplazarla con el teclado.
    <div
      ref={feedRef}
      role="log"
      aria-label="Conversación con el agente"
      tabIndex={0}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-reading [overflow-anchor:none] focus-visible:-outline-offset-2 short:gap-2 short:px-3 short:py-2"
    >
      {conversations.length === 0 ? (
        <EmptyState icon={Bot}>Escribe un mensaje para consultar al agente</EmptyState>
      ) : (
        conversations.map(exchange => <Exchange key={exchange.timestamp} exchange={exchange} />)
      )}
    </div>
  );
}
