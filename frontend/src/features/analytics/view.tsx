import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import {
  analyticsOverviewQuery,
  CHAT_INTERVALS,
  type ChatInterval,
  topChattersQuery,
} from '@/api/analytics';

import { AnalyticsEmpty } from './analytics-empty';
import { AnalyticsSkeleton } from './analytics-skeleton';
import { Content } from './content';
import { FollowersPanel } from './followers-panel';
import { MessagesPanel } from './messages-panel';
import { Frame, Screen } from './screen';
import { usePanels } from './use-panels';
import { useStreams } from './use-streams';

/** Con un directo en vivo los datos se actualizan solos. */
const LIVE_REFRESH_MS = 30_000;

function getRefreshMs(isLive: boolean): number | false {
  return isLive ? LIVE_REFRESH_MS : false;
}

/** Analíticas del canal propio. */
export function View() {
  const streams = useStreams(null, getRefreshMs);
  const { sessions, session, streamId } = streams;
  const [chatInterval, setChatInterval] = useState<ChatInterval>(CHAT_INTERVALS[0]);
  const panels = usePanels();

  // Sin esperar a las sesiones pediría el resumen del directo más reciente y luego el elegido.
  const overviewQuery = useQuery({
    ...analyticsOverviewQuery(streamId),
    enabled: streams.query.isSuccess,
    refetchInterval: ({ state }) => getRefreshMs(state.data?.is_live ?? session?.is_live ?? false),
  });
  // Sin directos registrados todavía puede haber chat reciente que mostrar.
  const hasSessions = sessions.length > 0;
  const recentQuery = useQuery({
    ...topChattersQuery(null, ''),
    enabled: streams.query.isSuccess && !hasSessions,
  });
  const overview = overviewQuery.data;

  // Una consulta que deja de usarse conserva su error.
  const recentError = hasSessions ? null : recentQuery.error;
  const error = streams.query.error ?? overviewQuery.error ?? recentError;

  function renderBody() {
    if (!overview || (!hasSessions && !recentQuery.data)) {
      return error ? null : <AnalyticsSkeleton />;
    }
    if (!hasSessions && recentQuery.data?.length === 0) {
      return (
        <AnalyticsEmpty title="No hay datos de analíticas disponibles">
          Las estadísticas se generarán automáticamente a medida que se transmitan sesiones o se
          registre actividad en el chat.
        </AnalyticsEmpty>
      );
    }
    return (
      <Content
        key={streamId}
        entrance={streams.entrance}
        overview={overview}
        session={session}
        streamId={streamId}
        interval={chatInterval}
        onIntervalChange={setChatInterval}
        onOpenMessages={panels.openMessages}
        onOpenFollowers={panels.openFollowers}
        refetchMs={getRefreshMs(overview.is_live)}
      />
    );
  }

  return (
    <Frame hasData>
      <Screen
        streams={streams}
        onChoose={id => {
          streams.choose(id);
          panels.closeAll();
        }}
        error={error}
      >
        {renderBody()}
      </Screen>
      <MessagesPanel
        channelId={null}
        open={panels.messagesOpen}
        selection={panels.selection}
        onClose={panels.closeMessages}
      />
      <FollowersPanel
        channelId={null}
        open={panels.followersOpen}
        streamId={streamId}
        sessionTitle={session?.title ?? ''}
        onClose={panels.closeFollowers}
      />
    </Frame>
  );
}
