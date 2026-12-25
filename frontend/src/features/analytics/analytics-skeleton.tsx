import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import {
  CARD_CLASS,
  CHARTS_GRID_CLASS,
  CHART_HEIGHT_CLASS,
  FIGURES_GRID_CLASS,
  OTHER_FIGURES_GRID_CLASS,
} from './layout';

const FIGURE_COUNT = 5;
const CHART_COUNT = 4;
const WIDE_CHART_INDEXES = new Set([0, 3]);

/** La forma del contenido mientras llega. Un canal ajeno no tiene los eventos: una cifra y un gráfico menos. */
export function AnalyticsSkeleton({ isOther = false }: { isOther?: boolean }) {
  const missing = isOther ? 1 : 0;
  return (
    <div
      role="status"
      aria-label="Cargando analíticas"
      className="flex w-full appear-1 flex-col gap-4"
    >
      <div className={isOther ? OTHER_FIGURES_GRID_CLASS : FIGURES_GRID_CLASS}>
        {Array.from({ length: FIGURE_COUNT - missing }, (_, index) => (
          <div
            key={index}
            className={cn(
              CARD_CLASS,
              'flex flex-col gap-2 px-3.5 py-3 short:gap-1 short:px-2 short:py-1.5'
            )}
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-22" />
              <Skeleton className="size-6.5 short:size-5" />
            </div>
            <Skeleton className="my-1 h-6 w-30" />
            <Skeleton className="h-2.5 w-35 max-w-full" />
          </div>
        ))}
      </div>

      <div className={CHARTS_GRID_CLASS}>
        {Array.from({ length: CHART_COUNT - missing }, (_, index) => (
          <div
            key={index}
            className={cn(
              CARD_CLASS,
              'flex flex-col gap-3 p-4 short:gap-1.5 short:px-2.5 short:py-2',
              WIDE_CHART_INDEXES.has(index) && 'col-span-full'
            )}
          >
            <Skeleton className="h-3 w-22" />
            <Skeleton className={cn('w-full', CHART_HEIGHT_CLASS)} />
          </div>
        ))}
      </div>
    </div>
  );
}
