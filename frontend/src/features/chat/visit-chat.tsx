import { useMutation, useQuery } from '@tanstack/react-query';
import { Tv } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';

import { channelsQuery, moderateChannel, type VisitAction } from '@/api/channels';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { formatNumber, formatTime } from '@/lib/format';
import { type ChatMessage, notify, useLive, type VisitState } from '@/live';

import { MessageFeed } from './message-feed';
import { VisitComposer } from './visit-composer';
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
function VisitHeader({ visit, isReconnecting }: { visit: Visit; isReconnecting: boolean }) {
  const { data } = useQuery({ ...channelsQuery(), refetchInterval: VIEWERS_REFRESH_MS });
  const viewers =
    [...(data?.moderated ?? []), ...(data?.recent ?? [])].find(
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
              En vivo · {formatNumber(viewers)} viendo
            </>
          )}
          {!isReconnecting && viewers === null && 'Sin transmitir'}
        </p>
      </div>
      <VisitRoleLabel role={visit.role} />
    </div>
  );
}

/** El chat de un canal ajeno: leer y escribir, y moderar si se es moderador ahí. */
export function VisitChat({ visit, isReconnecting }: { visit: Visit; isReconnecting: boolean }) {
  const messages = useLive(state => state.visit.messages);
  const [person, setPerson] = useState<ChatMessage | null>(null);
  const [asked, setAsked] = useState<{ type: 'ban' | 'purge'; message: ChatMessage } | null>(null);
  const canModerate = visit.role === 'moderator';

  const moderate = useMutation({
    mutationFn: ({ action }: { action: VisitAction; name: string }) =>
      moderateChannel(visit.channel_id, action),
    onSuccess: (_result, { action, name }) => notify.moderation(DONE[action.type](name)),
    onError: error => notify.error(error.message),
    onSettled: () => setAsked(null),
  });
  const askedName = asked?.message.display_name ?? '';

  function confirm(reason: string): void {
    if (!asked) return;
    const { type, message } = asked;
    const action: VisitAction =
      type === 'ban'
        ? { type, userId: message.user_id, reason }
        : { type, userId: message.user_id };
    moderate.mutate({ action, name: message.display_name });
  }

  return (
    <>
      <VisitHeader visit={visit} isReconnecting={isReconnecting} />
      <MessageFeed
        entries={messages}
        channelId={visit.channel_id}
        hasPhotos={false}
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
            onAsk={(type, message) => setAsked({ type, message })}
          />
        )}
      />
      <VisitComposer
        channelId={visit.channel_id}
        channelName={visit.display_name}
        sender={visit.as_login}
      />
      <Suspense fallback={null}>
        <VisitPerson
          person={person}
          channelId={visit.channel_id}
          channelName={visit.display_name}
          canModerate={canModerate}
          onAsk={(type, message) => setAsked({ type, message })}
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
    </>
  );
}
