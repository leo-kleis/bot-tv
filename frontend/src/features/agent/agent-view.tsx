import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useRef } from 'react';

import { agentUsageQuery, askAgent, clearAgentChat } from '@/api/agent';
import { preferencesQuery } from '@/api/preferences';
import { DisplaySettings } from '@/components/display-settings';
import type { MessageListHandle } from '@/components/message-list';
import { Notice } from '@/components/notice';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { ViewStrip } from '@/components/view-bar';
import { ViewLink } from '@/components/view-link';
import { INLINE_LINK } from '@/lib/link';
import { SETTINGS_PATHS } from '@/lib/paths';
import { dispatch, notify, useLive } from '@/live';

import { AgentComposer } from './agent-composer';
import { Conversation } from './conversation';
import { ModelPicker } from './model-picker';

const ASK_KEY = ['agent-ask'];

interface Question {
  question: string;
  /** El canal ajeno por el que se pregunta; null es el propio. */
  channelId: string | null;
  timestamp: string;
}

function useAskAgent(): {
  ask: (question: string, channelId: string | null) => void;
  isAsking: boolean;
} {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: ASK_KEY,
    mutationFn: ({ question, channelId }: Question) => askAgent(question, channelId),
    onMutate: ({ question, timestamp }) => dispatch({ type: 'agent/asked', question, timestamp }),
    onError: (error, { question, timestamp }) =>
      dispatch({ type: 'agent/failed', question, timestamp, message: error.message }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: agentUsageQuery().queryKey }),
  });
  return {
    ask: (question, channelId) =>
      mutate({ question, channelId, timestamp: new Date().toISOString() }),
    // Contada en toda la app: sigue en curso aunque se cambie de vista y se vuelva.
    isAsking: useIsMutating({ mutationKey: ASK_KEY }) > 0,
  };
}

/** Conversación con el agente de IA. */
export function AgentView() {
  const listRef = useRef<MessageListHandle>(null);
  const hasConversation = useLive(state => state.agentConversations.length > 0);
  const { ask, isAsking } = useAskAgent();
  const isKeyMissing = useQuery(preferencesQuery()).data?.gemini_key_saved_at === null;

  const clear = useMutation({
    mutationFn: clearAgentChat,
    onSuccess: () => {
      dispatch({ type: 'agent/cleared' });
      listRef.current?.goToEnd();
      // El botón desaparece con la conversación: el foco pasa a ella.
      listRef.current?.focus();
    },
    onError: error => notify.error(error.message),
  });

  return (
    <div className="flex h-full appear-children flex-col">
      <ViewStrip start={<ModelPicker disabled={isAsking} />}>
        {hasConversation && (
          <Tip label={isAsking ? 'Espera la respuesta' : 'Borrar la conversación y empezar otra'}>
            <Button
              variant="toolbar"
              size="xs"
              blocked={isAsking || clear.isPending}
              onClick={() => clear.mutate()}
            >
              <Trash2 aria-hidden="true" />
              <span className="slim:sr-only">Limpiar chat</span>
            </Button>
          </Tip>
        )}
        <DisplaySettings />
      </ViewStrip>

      <Conversation ref={listRef} />

      {isKeyMissing && (
        <div className="px-3 pb-2 phone:px-2.5 short:px-2.5">
          <Notice tone="warning">
            Para responder, el agente necesita tu clave de Gemini.{' '}
            <ViewLink to={SETTINGS_PATHS.agent} className={INLINE_LINK}>
              Agregarla
            </ViewLink>
          </Notice>
        </div>
      )}

      <AgentComposer
        isAsking={isAsking}
        canAsk={!isKeyMissing}
        onAsk={(question, channelId) => {
          ask(question, channelId);
          // Aunque se esté leyendo más arriba, lo que se pregunta queda a la vista.
          listRef.current?.goToEnd();
        }}
      />
    </div>
  );
}
