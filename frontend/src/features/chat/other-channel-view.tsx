import { useQuery } from '@tanstack/react-query';

import { channelsQuery } from '@/api/channels';
import { DisplaySettings } from '@/components/display-settings';
import { ViewBar } from '@/components/view-bar';
import { LoadingState } from '@/components/view-states';
import { CHAT_PATHS } from '@/lib/paths';
import { useLive } from '@/live';

import { ChannelFinder } from './channel-finder';
import { VisitChat } from './visit-chat';

/** El chat de un canal ajeno: elegir uno, o el que está abierto. */
export function OtherChannelView() {
  const { state, visit } = useLive(live => live.visit);
  // Hasta que llega el historial no se sabe si hay uno abierto.
  const isKnown = useLive(live => live.historyLoaded || !live.initialLoad);
  const { data } = useQuery(channelsQuery());
  return (
    <div className="flex h-full min-w-0 appear-children flex-col">
      <ViewBar
        label="Qué chat ver"
        paths={CHAT_PATHS}
        title={data?.used?.role === 'bot' ? 'Chat de un canal' : undefined}
      >
        {visit && <DisplaySettings />}
      </ViewBar>
      {visit && (
        <VisitChat key={visit.channel_id} visit={visit} isReconnecting={state === 'reconnecting'} />
      )}
      {!visit && (
        <div className="min-h-0 flex-1">
          {isKnown ? <ChannelFinder /> : <LoadingState>Cargando...</LoadingState>}
        </div>
      )}
    </div>
  );
}
