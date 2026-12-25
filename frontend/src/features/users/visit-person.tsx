import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Ban, BrushCleaning, MessageSquareOff, Signature } from 'lucide-react';
import { useState } from 'react';

import { type Chatter, visitedMessagesQuery } from '@/api/channels';
import { channelPersonQuery } from '@/api/users';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { RoleList } from '@/components/user-roles';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import type { Visit } from '@/hooks/use-moderated-visit';
import { getRoles } from '@/lib/roles';

import { FollowStatus } from './follow-status';
import { HistoryList } from './history-list';
import { chronological } from './history-messages';
import { type AskedAction, VisitModeration } from './visit-moderation';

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

const NOT_FOLLOWING = { is_follower: false };

/** Sus roles, su apodo y desde cuándo sigue el canal. Twitch solo se lo dice a los moderadores. */
function Summary({ channelId, userId }: { channelId: string; userId: string }) {
  const { data, isPending, isError, error } = useQuery(channelPersonQuery(channelId, userId));
  return (
    // Con alto fijo mientras llega: los mensajes de abajo no saltan.
    <div className="flex min-h-15 shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line-soft px-4 py-2.5 short:min-h-12 short:py-1.5">
      {isError && <p className="text-body-sm text-muted-foreground">{error.message}</p>}
      {!isPending && !isError && (
        <>
          <FollowStatus user={data ?? NOT_FOLLOWING} isOther />
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            {data?.nickname && (
              <span className="inline-flex items-center gap-1.5 text-body-sm text-highlight">
                <Signature aria-hidden="true" className="size-3.5" />
                <span className="sr-only">Apodo: </span>
                {data.nickname}
              </span>
            )}
            <RoleList roles={data ? getRoles(data) : []} />
          </div>
        </>
      )}
    </div>
  );
}

/** Alguien en el canal ajeno que está abierto: quién es ahí, qué escribió y cómo moderarlo. */
export function VisitPerson({
  person,
  visit,
  canModerate,
  onClose,
}: {
  person: Chatter | null;
  visit: Visit;
  canModerate: boolean;
  onClose: () => void;
}) {
  const channelId = visit.channel_id;
  const [asked, setAsked] = useState<AskedAction | null>(null);
  // El último que se abrió sigue a la vista mientras el panel se cierra.
  const [shown, setShown] = useState(person);
  if (person && person !== shown) setShown(person);
  return (
    <Drawer
      open={person !== null}
      onClose={onClose}
      title={shown?.display_name ?? ''}
      description={`En el chat de ${visit.display_name}, mientras lo tuviste abierto`}
      closeLabel="Cerrar los mensajes"
    >
      {shown && canModerate && <Summary channelId={channelId} userId={shown.user_id} />}
      {shown && <Messages key={shown.user_id} channelId={channelId} userId={shown.user_id} />}
      {shown && canModerate && (
        <div className="flex shrink-0 flex-wrap gap-2.5 border-t p-3.5 short:p-2.5">
          <Button
            variant="secondary"
            className="min-h-9 flex-1 text-caption phone:min-h-11"
            onClick={() => setAsked({ type: 'purge', person: shown })}
          >
            <BrushCleaning aria-hidden="true" className="text-warning" />
            Purgar mensajes
          </Button>
          <Button
            variant="destructive"
            className="min-h-9 flex-1 text-caption phone:min-h-11"
            onClick={() => setAsked({ type: 'ban', person: shown })}
          >
            <Ban aria-hidden="true" />
            Banear usuario
          </Button>
        </div>
      )}
      <VisitModeration visit={visit} asked={asked} onClose={() => setAsked(null)} />
    </Drawer>
  );
}
