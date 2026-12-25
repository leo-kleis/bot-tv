import { useQuery } from '@tanstack/react-query';
import { Tv, Users } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';

import { channelsQuery, type Chatter, sendToChannel, visitedPicture } from '@/api/channels';
import { ComposerSlot } from '@/components/composer-slot';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/user-avatar';
import type { AskedAction } from '@/features/users';
import type { Visit } from '@/hooks/use-moderated-visit';
import { useModerateVisit } from '@/hooks/use-moderate-visit';
import { useScreen } from '@/hooks/use-screen';
import { formatNumber, formatTime } from '@/lib/format';
import { useLive } from '@/live';

import { ChatComposer } from './chat-composer';
import { FavoriteButton } from './favorite-button';
import { MessageFeed } from './message-feed';
import { VisitPeople } from './visit-people';
import { VisitRoleLabel } from './visit-role';

const VisitMenu = lazy(async () => ({ default: (await import('./visit-menu')).VisitMenu }));
const VisitPerson = lazy(async () => ({
  default: (await import('@/features/users')).VisitPerson,
}));
const VisitModeration = lazy(async () => ({
  default: (await import('@/features/users')).VisitModeration,
}));

/** Cada cuánto se pregunta si sigue en vivo, y con cuánta gente. */
const VIEWERS_REFRESH_MS = 60_000;

/** Dónde se está, si transmite, y con qué rol. */
function VisitHeader({
  visit,
  isReconnecting,
  onShowPeople,
}: {
  visit: Visit;
  isReconnecting: boolean;
  /** Sin esto no hay lista que abrir: ya está a la vista, o no se modera ahí. */
  onShowPeople?: () => void;
}) {
  const { data } = useQuery({ ...channelsQuery(), refetchInterval: VIEWERS_REFRESH_MS });
  const viewers =
    [...(data?.favorites ?? []), ...(data?.moderated ?? []), ...(data?.recent ?? [])].find(
      channel => channel.channel_id === visit.channel_id
    )?.viewers ?? null;
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line-soft bg-panel px-5 py-2.5 phone:px-3.5 short:px-4 short:py-1.5">
      <UserAvatar
        userId={null}
        picture={visit.picture}
        name={visit.display_name}
        color="var(--highlight)"
        className="size-9 phone:size-9 short:size-7"
      />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-body font-bold">{visit.display_name}</h2>
        <p role="status" className="flex items-center gap-1.5 text-caption text-muted-foreground">
          {isReconnecting && 'Volviendo a conectar...'}
          {!isReconnecting && viewers !== null && (
            <>
              <Tv aria-hidden="true" className="size-3.5 text-success" />
              <span>
                <span className="slim:sr-only">En vivo · </span>
                {formatNumber(viewers)} viendo
              </span>
            </>
          )}
          {!isReconnecting && viewers === null && 'Sin transmitir'}
        </p>
      </div>
      <VisitRoleLabel role={visit.role} />
      <div className="flex shrink-0 items-center gap-1">
        <FavoriteButton channelId={visit.channel_id} name={visit.display_name} />
        {onShowPeople && (
          <Tip label="Ver usuarios en el chat">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Ver usuarios en el chat"
              className="phone:size-11"
              onClick={onShowPeople}
            >
              <Users aria-hidden="true" />
            </Button>
          </Tip>
        )}
      </div>
    </div>
  );
}

/** El chat de un canal ajeno: leer y escribir, y moderar si se es moderador ahí. */
export function VisitChat({ visit, isReconnecting }: { visit: Visit; isReconnecting: boolean }) {
  const messages = useLive(state => state.visit.messages);
  const [person, setPerson] = useState<Chatter | null>(null);
  const [asked, setAsked] = useState<AskedAction | null>(null);
  const canModerate = visit.role === 'moderator';
  const isDesktop = useScreen() === 'desktop';
  const [isPeopleOpen, setIsPeopleOpen] = useState(false);

  const moderate = useModerateVisit(visit.channel_id);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <VisitHeader
          visit={visit}
          isReconnecting={isReconnecting}
          onShowPeople={canModerate && !isDesktop ? () => setIsPeopleOpen(true) : undefined}
        />
        <MessageFeed
          entries={messages}
          channelId={visit.channel_id}
          pictureOf={visitedPicture}
          intro={
            messages.length > 0 && (
              <p className="px-5 pb-2 text-caption text-muted-foreground phone:px-3.5 short:px-4">
                Desde que abriste el canal, a las {formatTime(visit.opened_at)}.
              </p>
            )
          }
          onOpenProfile={setPerson}
          renderMenu={menu => (
            <VisitMenu
              {...menu}
              canModerate={canModerate}
              onSeeMessages={setPerson}
              onDelete={({ id, display_name: name }) => {
                if (id) moderate.mutate({ action: { type: 'delete', messageId: id }, name });
              }}
              onAsk={(type, target) => setAsked({ type, person: target })}
            />
          )}
        />
        <ChatComposer
          label={`Escribe un mensaje en el chat de ${visit.display_name}, como ${visit.as_login}`}
          placeholder={`En ${visit.display_name}`}
          leading={<ComposerSlot userId={visit.as_id} name={visit.as_login} />}
          onSend={message => sendToChannel({ channelId: visit.channel_id, message })}
        />
      </div>
      {canModerate && (
        <VisitPeople
          channelId={visit.channel_id}
          isOpen={isPeopleOpen}
          onClose={() => setIsPeopleOpen(false)}
          onOpenPerson={setPerson}
        />
      )}
      <Suspense fallback={null}>
        <VisitPerson
          person={person}
          visit={visit}
          canModerate={canModerate}
          onClose={() => setPerson(null)}
        />
        <VisitModeration visit={visit} asked={asked} onClose={() => setAsked(null)} />
      </Suspense>
    </div>
  );
}
