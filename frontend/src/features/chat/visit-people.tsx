import { useQuery } from '@tanstack/react-query';

import { type Chatter, chattersQuery, visitedPicture } from '@/api/channels';
import { ErrorState, LoadingState } from '@/components/view-states';
import { formatNumber, readableColor } from '@/lib/format';
import { getChatRoles } from '@/lib/roles';
import { type ChatMessage, useLive } from '@/live';

import { PeoplePanel, PersonButton } from './people-panel';

const REFRESH_MS = 60_000;

function PeopleCount({ channelId }: { channelId: string }) {
  const { data } = useQuery(chattersQuery(channelId));
  if (!data) return null;
  return (
    <span className="text-micro text-muted-foreground tabular-nums">
      {formatNumber(data.total)}
    </span>
  );
}

function PeopleList({
  channelId,
  onOpen,
}: {
  channelId: string;
  onOpen: (person: Chatter) => void;
}) {
  const query = useQuery({ ...chattersQuery(channelId), refetchInterval: REFRESH_MS });
  const messages = useLive(state => state.visit.messages);
  if (query.isPending)
    return <LoadingState className="flex-1">Cargando quién está...</LoadingState>;
  if (query.isError) {
    return (
      <div className="flex-1 p-3">
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  // Twitch solo da el nombre: el color y los roles se saben de quienes ya escribieron.
  const written = new Map<string | null, ChatMessage>();
  for (const message of messages) written.set(message.user_id, message);
  const people = query.data.people.toSorted((a, b) =>
    a.display_name.localeCompare(b.display_name, 'es', { sensitivity: 'base' })
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2.5 short:px-1.5 short:py-1">
      {people.length === 0 && (
        <p className="px-2.5 py-4 text-center text-micro text-muted-foreground">Vacío</p>
      )}
      {people.map(person => {
        const message = written.get(person.user_id);
        return (
          <PersonButton
            key={person.user_id}
            name={person.display_name}
            color={message ? readableColor(message.color_rgb) : 'var(--soft-foreground)'}
            userId={person.user_id}
            picture={visitedPicture(person.user_id)}
            roles={
              person.user_id === channelId
                ? [{ id: 'owner', label: 'Dueño del canal' }]
                : message
                  ? getChatRoles(message)
                  : []
            }
            onClick={() => onOpen(person)}
          />
        );
      })}
    </div>
  );
}

/** Quién está en el chat de un canal ajeno donde se modera. */
export function VisitPeople({
  channelId,
  isOpen,
  onClose,
  onOpenPerson,
}: {
  channelId: string;
  isOpen: boolean;
  onClose: () => void;
  onOpenPerson: (person: Chatter) => void;
}) {
  return (
    <PeoplePanel
      isOpen={isOpen}
      onClose={onClose}
      titleExtra={<PeopleCount channelId={channelId} />}
    >
      <PeopleList channelId={channelId} onOpen={onOpenPerson} />
    </PeoplePanel>
  );
}
