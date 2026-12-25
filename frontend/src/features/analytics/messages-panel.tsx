import { useInfiniteQuery } from '@tanstack/react-query';
import { MessageSquareOff } from 'lucide-react';
import { useState } from 'react';

import { type AnalyticsChannel, type SessionMessage, sessionMessagesQuery } from '@/api/analytics';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { formatExactDateTime } from '@/lib/format';

import { messagesText, personName } from './helpers';
import { PanelSearch } from './panel-search';
import type { MessagesSelection } from './selection';

function matchesFilter(message: SessionMessage, text: string): boolean {
  const author = `${message.nickname ?? ''} ${message.display_name ?? ''} ${message.username}`;
  return `${author} ${message.message}`.toLowerCase().includes(text);
}

function MessageItem({ message }: { message: SessionMessage }) {
  const name = personName(message);
  const showHandle = name.toLowerCase() !== message.username.toLowerCase();
  return (
    <li className="mx-3 mb-2 flex flex-col gap-1.5 rounded-sm border border-line-soft bg-secondary px-3 py-2.5 select-text short:mx-2 short:mb-1.5 short:px-2.5 short:py-1.5">
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-body-sm font-semibold">
          {name}
          {showHandle && ` (@${message.username})`}
        </span>
        <time
          dateTime={message.timestamp}
          className="shrink-0 font-mono text-micro whitespace-nowrap text-muted-foreground tabular-nums"
        >
          {formatExactDateTime(message.timestamp)}
        </time>
      </div>
      <p className="text-body leading-[1.45] wrap-anywhere text-soft-foreground">
        {message.message}
      </p>
    </li>
  );
}

interface MessagesBodyProps {
  messages: readonly SessionMessage[];
  pending: boolean;
  error: Error | null;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

/** Filtro, lista y "Cargar más". Vive dentro del panel: al abrirlo de nuevo el filtro parte vacío. */
function MessagesBody({
  messages,
  pending,
  error,
  onRetry,
  hasMore,
  loadingMore,
  onLoadMore,
}: MessagesBodyProps) {
  const [filter, setFilter] = useState('');
  const text = filter.trim().toLowerCase();
  const visible = text ? messages.filter(message => matchesFilter(message, text)) : messages;

  return (
    <>
      <PanelSearch
        value={filter}
        onChange={setFilter}
        placeholder="Filtrar mensajes cargados..."
        label="Filtrar mensajes cargados"
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]">
        {error && <ErrorState message={error.message} onRetry={onRetry} className="m-3" />}
        {pending ? (
          <LoadingState>Cargando mensajes...</LoadingState>
        ) : visible.length > 0 ? (
          <ul className="flex-1 py-2">
            {visible.map(message => (
              <MessageItem key={message.id} message={message} />
            ))}
          </ul>
        ) : (
          !error && (
            <EmptyState icon={MessageSquareOff}>
              {messages.length > 0
                ? 'Ningún mensaje coincide con el filtro.'
                : 'No hay mensajes registrados en esta selección.'}
            </EmptyState>
          )
        )}
        {hasMore && !pending && (
          <div className="flex shrink-0 justify-center p-2.5">
            <Button variant="outline" size="sm" blocked={loadingMore} onClick={onLoadMore}>
              {loadingMore ? (
                <>
                  <Spinner role="presentation" aria-hidden="true" className="size-3.5" />
                  Cargando más...
                </>
              ) : (
                'Cargar más'
              )}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

interface MessagesPanelProps {
  channelId: AnalyticsChannel;
  open: boolean;
  /** Se conserva al cerrar para que el panel no cambie de contenido mientras se va. */
  selection: MessagesSelection | null;
  onClose: () => void;
}

export function MessagesPanel({ selection, ...props }: MessagesPanelProps) {
  return selection && <MessagesDrawer {...props} selection={selection} />;
}

function MessagesDrawer({
  channelId,
  open,
  selection,
  onClose,
}: MessagesPanelProps & { selection: MessagesSelection }) {
  const { streamId, since, until, userId } = selection;
  // Cerrado no consulta ni se actualiza: el panel conserva solo la selección.
  const query = useInfiniteQuery({
    ...sessionMessagesQuery(channelId, { streamId, since, until, userId }),
    enabled: open,
  });
  const messages = query.data?.pages.flatMap(page => page.messages) ?? [];
  const total = query.data?.pages.at(-1)?.total ?? 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={selection.title}
      closeLabel="Cerrar panel de mensajes"
      description={
        <>
          {selection.subtitle && (
            <span className="block wrap-anywhere text-muted-foreground">{selection.subtitle}</span>
          )}
          <span className="block font-semibold text-highlight">
            {messagesText(total)} {total === 1 ? 'encontrado' : 'encontrados'}
          </span>
        </>
      }
    >
      <MessagesBody
        messages={messages}
        pending={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        hasMore={query.hasNextPage}
        loadingMore={query.isFetchingNextPage}
        onLoadMore={() => void query.fetchNextPage()}
      />
    </Drawer>
  );
}
