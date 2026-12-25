import { useIsFetching } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { ANALYTICS_KEY } from '@/api/analytics';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { ViewBar } from '@/components/view-bar';
import { ErrorState } from '@/components/view-states';
import { ANALYTICS_PATHS } from '@/lib/paths';
import { cn } from '@/lib/utils';

import { StreamBar } from './stream-bar';
import { type Streams, useRefresh } from './use-streams';

function RefreshButton() {
  const refresh = useRefresh();
  const isRefreshing = useIsFetching({ queryKey: [ANALYTICS_KEY] }) > 0;
  return (
    <Tip label="Actualizar datos de analíticas">
      <Button
        variant="toolbar"
        size="xs"
        blocked={isRefreshing}
        aria-busy={isRefreshing}
        onClick={refresh}
      >
        <RefreshCw aria-hidden="true" className={cn(isRefreshing && 'animate-spin')} />
        <span className="slim:sr-only">Actualizar</span>
      </Button>
    </Tip>
  );
}

/** El marco de la vista, con el paso de un canal al otro. */
export function Frame({ hasData, children }: { hasData: boolean; children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewBar label="Qué analíticas ver" paths={ANALYTICS_PATHS}>
        {hasData && <RefreshButton />}
      </ViewBar>
      {children}
    </div>
  );
}

interface ScreenProps {
  streams: Streams;
  onChoose: (streamId: string) => void;
  error: Error | null;
  children: ReactNode;
}

/** De qué directo se ven los datos, y los datos. */
export function Screen({ streams, onChoose, error, children }: ScreenProps) {
  const refresh = useRefresh();
  return (
    <>
      <StreamBar sessions={streams.sessions} value={streams.streamId} onChange={onChoose} />
      <div className="@container/view flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 phone:gap-3 phone:px-3 phone:pt-3 phone:pb-8 short:gap-2 short:px-3 short:py-2">
        {error && <ErrorState message={error.message} onRetry={refresh} />}
        {children}
      </div>
    </>
  );
}
