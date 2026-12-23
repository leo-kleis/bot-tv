import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { agentUsageQuery, askAgent, clearAgentChat } from '@/api/agent';
import { Composer } from '@/components/composer';
import { DisplaySettings } from '@/components/display-settings';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { dispatch, notify, useLive } from '@/live';

import { Conversation } from './conversation';
import { ModelPicker } from './model-picker';

const ASK_KEY = ['agent-ask'];

interface Question {
  question: string;
  timestamp: string;
}

function useAskAgent(): { ask: (question: string) => void; isAsking: boolean } {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: ASK_KEY,
    mutationFn: ({ question }: Question) => askAgent(question),
    onMutate: asked => dispatch({ type: 'agent/asked', ...asked }),
    onError: (error, asked) => dispatch({ type: 'agent/failed', ...asked, message: error.message }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: agentUsageQuery().queryKey }),
  });
  return {
    ask: question => mutate({ question, timestamp: new Date().toISOString() }),
    // Contada en toda la app: sigue en curso aunque se cambie de vista y se vuelva.
    isAsking: useIsMutating({ mutationKey: ASK_KEY }) > 0,
  };
}

/** Conversación con el agente de IA. */
export function AgentView() {
  const [text, setText] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);
  const hasConversation = useLive(state => state.agentConversations.length > 0);
  const { ask, isAsking } = useAskAgent();

  const clear = useMutation({
    mutationFn: clearAgentChat,
    onSuccess: () => {
      dispatch({ type: 'agent/cleared' });
      // El botón desaparece con la conversación: el foco pasa a ella.
      feedRef.current?.focus();
    },
    onError: error => notify.error(error.message),
  });

  return (
    <div className="flex h-full appear-children flex-col">
      <div className="flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-panel px-4 py-2.5 max-[340px]:gap-1.5 max-[340px]:px-2.5 short:min-h-8 short:px-3 short:py-1.5">
        <h2 className="flex min-w-0 items-center gap-2 text-h4 font-bold">
          <Bot aria-hidden="true" className="size-4.5 shrink-0 max-[340px]:hidden" />
          <span className="truncate">Agente IA</span>
        </h2>
        <div className="flex shrink-0 items-center gap-2 max-[340px]:gap-1.5">
          <DisplaySettings />
          {hasConversation && (
            <Tip label="Borrar la conversación y empezar otra">
              <Button
                variant="secondary"
                size="sm"
                disabled={isAsking || clear.isPending}
                onClick={() => clear.mutate()}
              >
                <Trash2 aria-hidden="true" />
                Limpiar chat
              </Button>
            </Tip>
          )}
        </div>
      </div>

      <Conversation ref={feedRef} />

      <Composer
        multiline
        value={text}
        onValueChange={setText}
        onSubmit={() => {
          ask(text.trim());
          setText('');
        }}
        label="Pregunta algo al agente"
        placeholder="Pregunta algo al agente..."
        sendLabel="Enviar mensaje al agente"
        busy={isAsking}
        canSend={text.trim() !== ''}
        toolbar={<ModelPicker disabled={isAsking} />}
      />
    </div>
  );
}
