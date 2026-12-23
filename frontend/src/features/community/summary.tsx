import { ChartColumn, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { formatNumber } from '@/lib/format';
import { useLive } from '@/live';
import { cn } from '@/lib/utils';

import { Section } from './section';
import { useFollowerSync } from './use-follower-sync';

const NO_VALUE = '—';

function Stat({
  value,
  label,
  className,
}: {
  value: string | number;
  label: string;
  className?: string;
}) {
  return (
    <div className="min-w-0 flex-1 rounded-lg border border-line-soft bg-secondary p-3 text-center select-none @max-[450px]:px-1 @max-[450px]:py-2 short:px-2 short:py-1.5">
      <div
        className={cn(
          'text-2xl leading-tight font-extrabold tabular-nums @max-[450px]:text-h1 short:text-h1',
          className
        )}
      >
        {value}
      </div>
      <div className="mt-1 text-caption text-muted-foreground @max-[450px]:text-micro short:text-micro">
        {label}
      </div>
    </div>
  );
}

function SyncProgress() {
  const progress = useLive(state => state.followers.progress);
  if (!progress) return null;

  const percent = progress.total > 0 ? Math.round((progress.count / progress.total) * 100) : 0;
  return (
    <div>
      <p className="mb-1.5 text-center text-micro text-muted-foreground">
        {progress.total > 0
          ? `${formatNumber(progress.count)} / ${formatNumber(progress.total)} seguidores`
          : 'Iniciando sincronización...'}
      </p>
      <Progress value={percent} className="h-2" aria-label="Progreso de la sincronización" />
    </div>
  );
}

export function Summary() {
  const lastSync = useLive(state => state.followers.lastSync);
  const progress = useLive(state => state.followers.progress);
  const newCount = useLive(state => state.followers.newLabels.length);
  const lostCount = useLive(state => state.followers.lostLabels.length);
  const sync = useFollowerSync();

  const isSyncing = sync.isSyncing || progress !== null;
  // Sin la primera sincronización del bot no hay con qué comparar.
  const isWaiting = isSyncing || lastSync === null;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6 phone:gap-4 short:gap-4">
      <Section icon={ChartColumn} title="Resumen">
        <div className="flex appear-children gap-3 [--appear-from:1] @max-[450px]:gap-2 short:gap-2">
          <Stat value={lastSync ? formatNumber(lastSync.total) : NO_VALUE} label="Total" />
          <Stat value={newCount || NO_VALUE} label="Nuevos" className="text-success" />
          <Stat value={lostCount || NO_VALUE} label="Perdidos" className="text-destructive" />
        </div>
        <SyncProgress />
        <Button className="w-full" blocked={isWaiting} aria-busy={isWaiting} onClick={sync.start}>
          {isWaiting ? (
            <Spinner role="presentation" aria-hidden="true" />
          ) : (
            <RefreshCw aria-hidden="true" />
          )}
          {isSyncing
            ? 'Sincronizando...'
            : lastSync === null
              ? 'Inicializando bot...'
              : 'Sincronizar ahora'}
        </Button>
        {sync.result && (
          <p
            role={sync.result.ok ? 'status' : 'alert'}
            className={cn(
              'rounded-lg border px-3 py-2 text-caption wrap-anywhere',
              sync.result.ok
                ? 'border-success/15 bg-success/8 text-success'
                : 'border-destructive/15 bg-destructive/8 text-destructive'
            )}
          >
            {sync.result.message}
          </p>
        )}
      </Section>
      {lastSync === null && (
        <p className="p-5 text-center text-body-sm text-muted-foreground">
          Los seguidores aparecerán cuando termine la primera sincronización.
        </p>
      )}
    </div>
  );
}
