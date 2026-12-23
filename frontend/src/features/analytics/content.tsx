import type { AnalyticsOverview, ChatInterval, StreamSession } from '@/api/analytics';
import { cn } from '@/lib/utils';

import { ChatActivityChart } from './chat-activity-chart';
import { EventsCard } from './events-card';
import { Figures } from './figures';
import { CHARTS_GRID_CLASS } from './layout';
import type { MessagesSelection } from './selection';
import { TopChattersChart } from './top-chatters-chart';
import { ViewersChart } from './viewers-chart';

/**
 * Cómo aparecen las tarjetas: una tras otra al abrir la vista, sin espera si antes se vio el esqueleto
 * (`loaded`), o en su lugar.
 */
type Entrance = 'opening' | 'loaded' | 'none';

const ENTRANCE_CLASS: Record<Entrance, string> = {
  opening: 'appear-children',
  loaded: 'appear-children [--appear-base:0ms]',
  none: '',
};

interface ContentProps {
  entrance: Entrance;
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
  entrance,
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
        className={ENTRANCE_CLASS[entrance]}
        overview={overview}
        session={session}
        onOpenFollowers={streamId ? onOpenFollowers : null}
      />
      <div className={cn(CHARTS_GRID_CLASS, ENTRANCE_CLASS[entrance], '[--appear-from:3]')}>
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
