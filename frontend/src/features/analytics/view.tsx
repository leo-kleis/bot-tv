import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  ANALYTICS_KEY,
  CHAT_INTERVALS,
  type ChatInterval,
  analyticsOverviewQuery,
  streamSessionsQuery,
  topChattersQuery,
} from '@/api/analytics';
import { ErrorState } from '@/components/view-states';

import { AnalyticsEmpty } from './analytics-empty';
import { AnalyticsSkeleton } from './analytics-skeleton';
import { Content } from './content';
import { FilterBar } from './filter-bar';
import { FollowersPanel } from './followers-panel';
import { pickSession } from './helpers';
import { MessagesPanel } from './messages-panel';
import { usePanels } from './use-panels';

/** Con un directo en vivo los datos se actualizan solos; el navegador pausa esto en segundo plano. */
const LIVE_REFRESH_MS = 30_000;

export function View() {
  const queryClient = useQueryClient();
  const [chosenId, setChosenId] = useState('');
  const [chatInterval, setChatInterval] = useState<ChatInterval>(CHAT_INTERVALS[0]);
  const panels = usePanels();
  const [wasLoaded] = useState(
    () => queryClient.getQueryData(streamSessionsQuery().queryKey) !== undefined
  );

  const sessionsQuery = useQuery({
    ...streamSessionsQuery(),
    refetchInterval: query =>
      pickSession(query.state.data ?? [], chosenId)?.is_live ? LIVE_REFRESH_MS : false,
  });
  const sessions = sessionsQuery.data ?? [];
  const session = pickSession(sessions, chosenId);
  const streamId = session?.stream_id ?? '';

  // Sin esperar a las sesiones pediría el resumen del directo más reciente y luego el elegido.
  const overviewQuery = useQuery({
    ...analyticsOverviewQuery(streamId),
    enabled: sessionsQuery.isSuccess,
    refetchInterval: query =>
      (query.state.data?.is_live ?? session?.is_live) ? LIVE_REFRESH_MS : false,
  });
  // Sin directos registrados todavía puede haber chat reciente que mostrar.
  const hasSessions = sessions.length > 0;
  const recentQuery = useQuery({
    ...topChattersQuery(''),
    enabled: sessionsQuery.isSuccess && !hasSessions,
  });
  const overview = overviewQuery.data;
  const refetchMs = (overview?.is_live ?? session?.is_live) ? LIVE_REFRESH_MS : false;

  const refreshing = useIsFetching({ queryKey: [ANALYTICS_KEY] }) > 0;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: [ANALYTICS_KEY] });
  // Una consulta que deja de usarse conserva su error.
  const recentError = hasSessions ? null : recentQuery.error;
  const error = sessionsQuery.error ?? overviewQuery.error ?? recentError;

  function selectSession(id: string) {
    setChosenId(id);
    panels.closeAll();
  }

  function renderBody() {
    if (!overview || (!hasSessions && !recentQuery.data)) {
      return error ? null : <AnalyticsSkeleton />;
    }
    if (!hasSessions && recentQuery.data?.length === 0) return <AnalyticsEmpty onRetry={refresh} />;
    return (
      <Content
        key={streamId}
        // Elegir otro directo cambia los datos en su lugar, sin repetir la entrada.
        entrance={chosenId !== '' ? 'none' : wasLoaded ? 'opening' : 'loaded'}
        overview={overview}
        session={session}
        streamId={streamId}
        interval={chatInterval}
        onIntervalChange={setChatInterval}
        onOpenMessages={panels.openMessages}
        onOpenFollowers={panels.openFollowers}
        refetchMs={refetchMs}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FilterBar
        sessions={sessions}
        value={streamId}
        onChange={selectSession}
        onRefresh={refresh}
        refreshing={refreshing}
      />
      <div className="@container/view flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 phone:gap-3 phone:px-3 phone:pt-3 phone:pb-8 short:gap-2 short:px-3 short:py-2">
        {error && <ErrorState message={error.message} onRetry={refresh} />}
        {renderBody()}
      </div>

      <MessagesPanel
        open={panels.messagesOpen}
        selection={panels.selection}
        onClose={panels.closeMessages}
      />
      <FollowersPanel
        open={panels.followersOpen}
        streamId={streamId}
        sessionTitle={session?.title ?? ''}
        onClose={panels.closeFollowers}
      />
    </div>
  );
}
