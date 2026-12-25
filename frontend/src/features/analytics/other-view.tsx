import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import {
  CHAT_INTERVALS,
  type ChatInterval,
  followerEventsQuery,
  otherOverviewQuery,
} from '@/api/analytics';
import { visitPreferencesQuery } from '@/api/channels';
import { OtherChannelGate } from '@/components/other-channel';
import { ViewLink } from '@/components/view-link';
import { useModeratedVisit, type Visit } from '@/hooks/use-moderated-visit';
import { SETTINGS_PATHS } from '@/lib/paths';
import { cn } from '@/lib/utils';

import { AnalyticsEmpty } from './analytics-empty';
import { AnalyticsSkeleton } from './analytics-skeleton';
import { ChatActivityChart } from './chat-activity-chart';
import { Coverage } from './coverage';
import { FollowersPanel } from './followers-panel';
import { CHARTS_GRID_CLASS, ENTRANCE_CLASS } from './layout';
import { MessagesPanel } from './messages-panel';
import { OtherFigures } from './other-figures';
import { Frame, Screen } from './screen';
import { TopChattersChart } from './top-chatters-chart';
import { usePanels } from './use-panels';
import { type Streams, useStreams } from './use-streams';
import { ViewersChart } from './viewers-chart';

/** Se guarda un dato por minuto. Y el canal está abierto: en cualquier momento empieza un directo. */
const REFRESH_MS = 60_000;

function NoStreams({ visit }: { visit: Visit }) {
  const { data } = useQuery(visitPreferencesQuery());
  return (
    <AnalyticsEmpty title={`Todavía no hay directos de ${visit.display_name}`}>
      {data?.is_saving === false ? (
        <>
          Apagaste guardar el chat de otros canales. Se enciende en{' '}
          <ViewLink to={SETTINGS_PATHS.preferences} className="text-highlight underline">
            Preferencias
          </ViewLink>
          .
        </>
      ) : (
        'Se registran mientras lo tienes abierto y está en vivo.'
      )}
    </AnalyticsEmpty>
  );
}

interface OtherContentProps {
  channelId: string;
  streams: Streams;
  interval: ChatInterval;
  onIntervalChange: (interval: ChatInterval) => void;
  panels: ReturnType<typeof usePanels>;
}

/** Cifras y gráficos de un directo ajeno. Se monta de nuevo en cada uno (por su `key`). */
function OtherContent({
  channelId,
  streams,
  interval,
  onIntervalChange,
  panels,
}: OtherContentProps) {
  const { session, streamId } = streams;
  const refetchMs: number | false = session?.is_live ? REFRESH_MS : false;
  const overview = useQuery({
    ...otherOverviewQuery(channelId, streamId),
    refetchInterval: refetchMs,
  });
  // Lo dice Twitch: si no responde, el resto se ve igual, y el panel muestra por qué.
  const followers = useQuery({
    ...followerEventsQuery(channelId, streamId),
    refetchInterval: refetchMs,
  });
  if (!overview.data) return overview.error ? null : <AnalyticsSkeleton isOther />;

  const entrance = ENTRANCE_CLASS[streams.entrance];
  const chart = { channelId, streamId, refetchMs };
  return (
    <>
      <OtherFigures
        className={entrance}
        overview={overview.data}
        newFollowers={followers.data?.new_count ?? null}
        onOpenFollowers={panels.openFollowers}
      />
      <Coverage overview={overview.data} />
      <div className={cn(CHARTS_GRID_CLASS, entrance, '[--appear-from:3]')}>
        <ViewersChart {...chart} startedAt={overview.data.started_at} />
        <ChatActivityChart
          {...chart}
          interval={interval}
          onIntervalChange={onIntervalChange}
          onSelect={panels.openMessages}
        />
        <TopChattersChart {...chart} onSelect={panels.openMessages} />
      </div>
    </>
  );
}

function OtherAnalytics({ visit }: { visit: Visit }) {
  const channelId = visit.channel_id;
  const streams = useStreams(channelId, () => REFRESH_MS);
  const { query, sessions, session, streamId } = streams;
  const [chatInterval, setChatInterval] = useState<ChatInterval>(CHAT_INTERVALS[0]);
  const panels = usePanels();
  // Comparte la consulta del contenido: aquí solo interesa si falló.
  const overview = useQuery(otherOverviewQuery(channelId, streamId));

  function renderBody() {
    if (query.isPending) return <AnalyticsSkeleton isOther />;
    if (sessions.length === 0) {
      return query.isError ? null : <NoStreams visit={visit} />;
    }
    return (
      <OtherContent
        key={streamId}
        channelId={channelId}
        streams={streams}
        interval={chatInterval}
        onIntervalChange={setChatInterval}
        panels={panels}
      />
    );
  }

  return (
    <>
      <Screen
        streams={streams}
        onChoose={id => {
          streams.choose(id);
          panels.closeAll();
        }}
        error={query.error ?? overview.error}
      >
        {renderBody()}
      </Screen>
      <MessagesPanel
        channelId={channelId}
        open={panels.messagesOpen}
        selection={panels.selection}
        onClose={panels.closeMessages}
      />
      <FollowersPanel
        channelId={channelId}
        open={panels.followersOpen}
        streamId={streamId}
        sessionTitle={session?.title ?? ''}
        onClose={panels.closeFollowers}
      />
    </>
  );
}

/** Analíticas del canal ajeno que está abierto, si se modera ahí. */
export function OtherView() {
  const hasData = useModeratedVisit() !== null;
  return (
    <Frame hasData={hasData}>
      <OtherChannelGate>
        {visit => <OtherAnalytics key={visit.channel_id} visit={visit} />}
      </OtherChannelGate>
    </Frame>
  );
}
