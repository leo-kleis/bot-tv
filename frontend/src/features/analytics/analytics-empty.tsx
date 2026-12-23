import { ChartLine, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

import { CARD_CLASS } from './layout';
import { cn } from '@/lib/utils';

/** Aún no hay directos ni actividad que analizar. */
export function AnalyticsEmpty({ onRetry }: { onRetry: () => void }) {
  return (
    <Empty
      className={cn(
        CARD_CLASS,
        'mx-auto my-5 max-w-130 flex-none gap-3 px-6 py-12 short:my-2 short:gap-2 short:px-4 short:py-5'
      )}
    >
      <EmptyHeader className="max-w-110 gap-3 short:gap-2">
        <EmptyMedia className="mb-0 size-14 rounded-full border border-line bg-accent text-ring short:size-10 [&_svg]:size-6 short:[&_svg]:size-4.5">
          <ChartLine aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={2} className="text-h2 font-bold short:text-body-sm">
          No hay datos de analíticas disponibles
        </EmptyTitle>
        <EmptyDescription className="text-body-sm short:text-micro">
          Las estadísticas se generarán automáticamente a medida que se transmitan sesiones o se
          registre actividad en el chat.
        </EmptyDescription>
      </EmptyHeader>
      <Button variant="secondary" onClick={onRetry} className="mt-2 text-highlight">
        <RefreshCw aria-hidden="true" />
        Comprobar nuevamente
      </Button>
    </Empty>
  );
}
