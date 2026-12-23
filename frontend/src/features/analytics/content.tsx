import type { AnalyticsOverview, ChatInterval, StreamSession } from '@/api/analytics';

import { ChatActivityChart } from './chat-activity-chart';
import { EventsCard } from './events-card';
import { Figures } from './figures';
import { CHARTS_GRID_CLASS } from './layout';
import type { MessagesSelection } from './selection';
import { TopChattersChart } from './top-chatters-chart';
import { ViewersChart } from './viewers-chart';

interface ContentProps {
  overview: AnalyticsOverview;
  session: StreamSession | undefined;
  streamId: string;
  interval: ChatInterval;
  onIntervalChange: (interval: ChatInterval) => void;
  onOpenMessages: (selection: MessagesSelection) => void;
  onOpenFollowers: () => void;
  /** Cada cuántos milisegundos se actualizan los datos; falso si el directo ya terminó. */
  refetchMs: number | false;
}

/** Cifras y gráficos de un directo. Se monta de nuevo en cada sesión (por su `key`). */
export function Content({
  overview,
  session,
  streamId,
  interval,
  onIntervalChange,
  onOpenMessages,
  onOpenFollowers,
  refetchMs,
}: ContentProps) {
  return (
    <>
      <Figures
        overview={overview}
        session={session}
        onOpenFollowers={streamId ? onOpenFollowers : null}
      />
      <div className={CHARTS_GRID_CLASS}>
        <ViewersChart streamId={streamId} startedAt={session?.started_at} refetchMs={refetchMs} />
        <ChatActivityChart
          streamId={streamId}
          interval={interval}
          onIntervalChange={onIntervalChange}
          onSelect={onOpenMessages}
          refetchMs={refetchMs}
        />
        <TopChattersChart streamId={streamId} onSelect={onOpenMessages} refetchMs={refetchMs} />
        <EventsCard streamId={streamId} startedAt={session?.started_at} refetchMs={refetchMs} />
      </div>
    </>
  );
}
