import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ANALYTICS_KEY, type AnalyticsChannel, streamSessionsQuery } from '@/api/analytics';

import { pickSession } from './helpers';

/** Pide de nuevo todo lo que se ve. */
export function useRefresh(): () => void {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: [ANALYTICS_KEY] });
}

/**
 * Los directos de un canal y el que se está viendo. `getRefreshMs` dice cada cuánto volver a
 * preguntar, según si ese está en vivo; el navegador pausa esto en segundo plano.
 */
export function useStreams(
  channelId: AnalyticsChannel,
  getRefreshMs: (isLive: boolean) => number | false
) {
  const queryClient = useQueryClient();
  const [chosenId, setChosenId] = useState('');
  const [wasLoaded] = useState(
    () => queryClient.getQueryData(streamSessionsQuery(channelId).queryKey) !== undefined
  );
  const query = useQuery({
    ...streamSessionsQuery(channelId),
    refetchInterval: ({ state }) =>
      getRefreshMs(pickSession(state.data ?? [], chosenId)?.is_live ?? false),
  });
  const sessions = query.data ?? [];
  const session = pickSession(sessions, chosenId);

  return {
    query,
    sessions,
    session,
    streamId: session?.stream_id ?? '',
    choose: setChosenId,
    // Elegir otro directo cambia los datos en su lugar, sin repetir la entrada.
    entrance: chosenId !== '' ? 'none' : wasLoaded ? 'opening' : 'loaded',
  } as const;
}

export type Streams = ReturnType<typeof useStreams>;
