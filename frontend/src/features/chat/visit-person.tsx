import { useInfiniteQuery } from '@tanstack/react-query';
import { Ban, BrushCleaning, MessageSquareOff } from 'lucide-react';
import { useState } from 'react';

import { visitedMessagesQuery } from '@/api/channels';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { chronological, HistoryList } from '@/features/users';
import type { ChatMessage } from '@/live';

function Messages({ channelId, userId }: { channelId: string; userId: string }) {
  const query = useInfiniteQuery(visitedMessagesQuery(channelId, userId));
  if (query.isPending) {
    return <LoadingState className="h-auto flex-1">Cargando mensajes...</LoadingState>;
  }
  if (query.isError) {
    return (
      <div className="flex-1 p-4">
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  const messages = chronological(query.data);
  if (messages.length === 0) {
    return (
      <EmptyState icon={MessageSquareOff} className="h-auto flex-1">
        No hay mensajes guardados.
      </EmptyState>
    );
  }
  return (
    <HistoryList
      messages={messages}
      hasMore={query.hasNextPage}
      isLoadingMore={query.isFetchingNextPage}
      onLoadMore={() => void query.fetchNextPage()}
    />
  );
}

/** Lo que una persona escribió en ese canal mientras se tuvo abierto. */
export function VisitPerson({
  person,
  channelId,
  channelName,
  canModerate,
  onAsk,
  onClose,
}: {
  person: ChatMessage | null;
  channelId: string;
  channelName: string;
  canModerate: boolean;
  onAsk: (type: 'ban' | 'purge', message: ChatMessage) => void;
  onClose: () => void;
}) {
  // El último que se abrió sigue a la vista mientras el panel se cierra.
  const [shown, setShown] = useState(person);
  if (person && person !== shown) setShown(person);
  return (
    <Drawer
      open={person !== null}
      onClose={onClose}
      title={shown?.display_name ?? ''}
      description={`En el chat de ${channelName}, mientras lo tuviste abierto`}
      closeLabel="Cerrar los mensajes"
    >
      {shown && <Messages key={shown.user_id} channelId={channelId} userId={shown.user_id} />}
      {shown && canModerate && (
        <div className="flex shrink-0 flex-wrap gap-2.5 border-t p-3.5 short:p-2.5">
          <Button
            variant="secondary"
            className="min-h-9 flex-1 text-caption phone:min-h-11"
            onClick={() => onAsk('purge', shown)}
          >
            <BrushCleaning aria-hidden="true" className="text-warning" />
            Purgar mensajes
          </Button>
          <Button
            variant="destructive"
            className="min-h-9 flex-1 text-caption phone:min-h-11"
            onClick={() => onAsk('ban', shown)}
          >
            <Ban aria-hidden="true" />
            Banear usuario
          </Button>
        </div>
      )}
    </Drawer>
  );
}
