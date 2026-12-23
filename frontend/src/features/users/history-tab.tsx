import { MessageSquareOff } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';

import { HistoryFilters } from './history-filters';
import { HistoryList } from './history-list';
import type { UserHistory } from './use-history';

function HistoryBody({ history }: { history: UserHistory }) {
  const { query, messages } = history;

  if (query.isPending) {
    return <LoadingState className="h-auto flex-1">Cargando mensajes...</LoadingState>;
  }
  if (query.isError) {
    return (
      <div className="p-4">
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  if (messages.length === 0) {
    return (
      <EmptyState icon={MessageSquareOff} className="h-auto flex-1">
        No hay mensajes registrados.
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

export function HistoryTab({ history }: { history: UserHistory }) {
  return (
    <>
      <HistoryFilters history={history} />
      <HistoryBody history={history} />
    </>
  );
}
