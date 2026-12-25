import { useQuery } from '@tanstack/react-query';
import { Heart, HeartCrack, UserX } from 'lucide-react';
import { useState } from 'react';

import { type AnalyticsChannel, type FollowerEvent, followerEventsQuery } from '@/api/analytics';
import { visitedPicture } from '@/api/channels';
import { Drawer } from '@/components/drawer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserAvatar } from '@/components/user-avatar';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { formatExactDateTime } from '@/lib/format';

import { personName } from './helpers';
import { PanelSearch } from './panel-search';

const FOLLOWERS_TABS = ['all', 'follow', 'unfollow'] as const;
type FollowersTab = (typeof FOLLOWERS_TABS)[number];

function isFollowersTab(value: string): value is FollowersTab {
  return FOLLOWERS_TABS.some(tab => tab === value);
}

function FollowerItem({ event, isOther }: { event: FollowerEvent; isOther: boolean }) {
  const name = personName(event);
  const isFollow = event.event_kind === 'follow';
  const KindIcon = isFollow ? Heart : HeartCrack;
  return (
    <li className="flex min-w-0 items-center gap-2.5 rounded-sm border border-line-soft bg-secondary px-3 py-2.5 select-text phone:flex-wrap short:px-2 short:py-1.5">
      <UserAvatar
        userId={event.user_id}
        picture={isOther ? visitedPicture(event.user_id) : null}
        name={name}
        color="var(--highlight)"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body-sm font-semibold wrap-anywhere">{name}</span>
        <span className="text-micro wrap-anywhere text-muted-foreground">@{event.username}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 phone:ml-auto">
        <span className="inline-flex items-center gap-1.5 text-caption font-medium whitespace-nowrap text-soft-foreground">
          <KindIcon
            aria-hidden="true"
            className={isFollow ? 'size-3.5 text-success' : 'size-3.5 text-destructive'}
          />
          {isFollow ? 'Nuevo seguidor' : 'Dejó de seguir'}
        </span>
        <time
          dateTime={event.timestamp}
          className="font-mono text-micro whitespace-nowrap text-muted-foreground tabular-nums"
        >
          {formatExactDateTime(event.timestamp)}
        </time>
      </div>
    </li>
  );
}

interface FollowersBodyProps {
  /** De un canal ajeno solo se sabe quién empezó a seguir: no hay pestañas que separar. */
  isOther: boolean;
  events: readonly FollowerEvent[];
  newCount: number;
  lostCount: number;
  pending: boolean;
  error: Error | null;
  onRetry: () => void;
}

/** Pestañas, búsqueda y lista. Vive dentro del panel: al abrirlo de nuevo parte en "Todos" y sin búsqueda. */
function FollowersBody({
  isOther,
  events,
  newCount,
  lostCount,
  pending,
  error,
  onRetry,
}: FollowersBodyProps) {
  const [tab, setTab] = useState<FollowersTab>('all');
  const [search, setSearch] = useState('');
  const text = search.trim().toLowerCase();
  const visible = events.filter(event => {
    if (tab !== 'all' && event.event_kind !== tab) return false;
    return (
      !text ||
      `${event.nickname ?? ''} ${event.display_name ?? ''} ${event.username}`
        .toLowerCase()
        .includes(text)
    );
  });

  const list = (
    <>
      {error && <ErrorState message={error.message} onRetry={onRetry} className="m-3" />}
      {pending ? (
        <LoadingState>Cargando seguidores de la sesión...</LoadingState>
      ) : visible.length > 0 ? (
        <ul className="flex flex-col gap-2 p-3 short:gap-1.5">
          {visible.map(event => (
            <FollowerItem
              key={`${event.user_id}-${event.event_kind}-${event.timestamp}`}
              event={event}
              isOther={isOther}
            />
          ))}
        </ul>
      ) : (
        !error && (
          <EmptyState icon={UserX}>
            {events.length > 0
              ? 'Ningún usuario coincide con el filtro.'
              : isOther
                ? 'Nadie de este directo sigue hoy el canal.'
                : 'Sin movimientos de seguidores registrados en esta sesión.'}
          </EmptyState>
        )
      )}
    </>
  );
  const searchField = (
    <PanelSearch
      value={search}
      onChange={setSearch}
      placeholder="Buscar por nombre o usuario..."
      label="Buscar por nombre o usuario"
    />
  );

  if (isOther) {
    return (
      <>
        {searchField}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{list}</div>
      </>
    );
  }
  return (
    <Tabs
      value={tab}
      onValueChange={value => {
        if (isFollowersTab(value)) setTab(value);
      }}
      className="min-h-0 flex-1 gap-0"
    >
      <TabsList variant="line" aria-label="Filtrar movimientos de seguidores" className="shrink-0">
        <TabsTrigger value="all">Todos ({events.length})</TabsTrigger>
        <TabsTrigger value="follow">Nuevos ({newCount})</TabsTrigger>
        <TabsTrigger value="unfollow">Perdidos ({lostCount})</TabsTrigger>
      </TabsList>
      {searchField}
      {FOLLOWERS_TABS.map(value => (
        <TabsContent
          key={value}
          value={value}
          className="flex min-h-0 flex-col overflow-y-auto rounded-none"
        >
          {value === tab && list}
        </TabsContent>
      ))}
    </Tabs>
  );
}

interface FollowersPanelProps {
  channelId: AnalyticsChannel;
  open: boolean;
  streamId: string;
  sessionTitle: string;
  onClose: () => void;
}

export function FollowersPanel({
  channelId,
  open,
  streamId,
  sessionTitle,
  onClose,
}: FollowersPanelProps) {
  // Cerrado no consulta: cada vez que se abre trae los movimientos al día.
  const query = useQuery({
    ...followerEventsQuery(channelId, streamId),
    enabled: open && streamId !== '',
  });
  const isOther = channelId !== null;
  const events = query.data?.events ?? [];
  const newCount = query.data?.new_count ?? events.length;
  const lostCount = query.data?.lost_count ?? 0;
  const net = newCount - lostCount;
  const title = isOther ? 'Nuevos seguidores' : 'Balance de seguidores';
  const detail = isOther
    ? 'Empezaron a seguir en el directo y siguen hoy'
    : `+${newCount} nuevos / -${lostCount} perdidos`;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${title} (${net > 0 ? '+' : ''}${net})`}
      closeLabel="Cerrar detalle de seguidores"
      description={sessionTitle ? `${sessionTitle} · ${detail}` : detail}
    >
      <FollowersBody
        isOther={isOther}
        events={events}
        newCount={newCount}
        lostCount={lostCount}
        pending={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    </Drawer>
  );
}
