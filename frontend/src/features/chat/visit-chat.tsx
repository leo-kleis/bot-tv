import { useMutation, useQuery } from '@tanstack/react-query';
import { Tv, Users } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';

import {
  channelsQuery,
  type Chatter,
  moderateChannel,
  type VisitAction,
  visitedPicture,
} from '@/api/channels';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/user-avatar';
import { useScreen } from '@/hooks/use-screen';
import { formatNumber, formatTime } from '@/lib/format';
import { notify, useLive, type VisitState } from '@/live';

import { FavoriteButton } from './favorite-button';
import { MessageFeed } from './message-feed';
import { VisitComposer } from './visit-composer';
import { VisitPeople } from './visit-people';
import { VisitRoleLabel } from './visit-role';

const VisitMenu = lazy(async () => ({ default: (await import('./visit-menu')).VisitMenu }));
const VisitPerson = lazy(async () => ({ default: (await import('./visit-person')).VisitPerson }));

type Visit = NonNullable<VisitState['visit']>;

/** Cada cuánto se pregunta si sigue en vivo, y con cuánta gente. */
const VIEWERS_REFRESH_MS = 60_000;

const DONE: Record<VisitAction['type'], (name: string) => string> = {
  ban: name => `Baneaste a ${name}.`,
  purge: name => `Purgaste los mensajes de ${name}.`,
  delete: name => `Borraste un mensaje de ${name}.`,
};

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
  const [asked, setAsked] = useState<{ type: 'ban' | 'purge'; person: Chatter } | null>(null);
  const canModerate = visit.role === 'moderator';
  const isDesktop = useScreen() === 'desktop';
  const [isPeopleOpen, setIsPeopleOpen] = useState(false);

  const moderate = useMutation({
    mutationFn: ({ action }: { action: VisitAction; name: string }) =>
      moderateChannel(visit.channel_id, action),
    onSuccess: (_result, { action, name }) => notify.moderation(DONE[action.type](name)),
    onError: error => notify.error(error.message),
    onSettled: () => setAsked(null),
  });
  const askedName = asked?.person.display_name ?? '';

  function confirm(reason: string): void {
    if (!asked) return;
    const { type, person: target } = asked;
    const action: VisitAction =
      type === 'ban' ? { type, userId: target.user_id, reason } : { type, userId: target.user_id };
    moderate.mutate({ action, name: target.display_name });
  }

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
        <VisitComposer
          channelId={visit.channel_id}
          channelName={visit.display_name}
          senderId={visit.as_id}
          sender={visit.as_login}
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
          channelId={visit.channel_id}
          channelName={visit.display_name}
          canModerate={canModerate}
          onAsk={(type, target) => setAsked({ type, person: target })}
          onClose={() => setPerson(null)}
        />
      </Suspense>
      <ConfirmDialog
        open={asked?.type === 'ban'}
        title={`¿Banear a ${askedName}?`}
        description={`Perderá el acceso al chat de ${visit.display_name}.`}
        tone="danger"
        confirmLabel="Banear usuario"
        inputLabel="Razón del baneo (opcional)"
        pending={moderate.isPending}
        onConfirm={confirm}
        onCancel={() => setAsked(null)}
      />
      <ConfirmDialog
        open={asked?.type === 'purge'}
        title={`¿Purgar a ${askedName}?`}
        description={`Se limpiarán sus mensajes recientes en el chat de ${visit.display_name}.`}
        tone="warning"
        confirmLabel="Purgar mensajes"
        pending={moderate.isPending}
        onConfirm={confirm}
        onCancel={() => setAsked(null)}
      />
    </div>
  );
}
