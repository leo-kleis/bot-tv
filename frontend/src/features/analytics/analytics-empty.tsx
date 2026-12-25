import { ChartLine, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

import { cn } from '@/lib/utils';

import { CARD_CLASS } from './layout';
import { useRefresh } from './use-streams';

interface AnalyticsEmptyProps {
  title: string;
  /** Cuándo habrá algo, o qué falta para que lo haya. */
  children: ReactNode;
}

/** Aún no hay directos ni actividad que analizar. */
export function AnalyticsEmpty({ title, children }: AnalyticsEmptyProps) {
  const refresh = useRefresh();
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
          {title}
        </EmptyTitle>
        <EmptyDescription className="text-body-sm short:text-micro">{children}</EmptyDescription>
      </EmptyHeader>
      <Button variant="secondary" onClick={refresh} className="mt-2 text-highlight">
        <RefreshCw aria-hidden="true" />
        Comprobar nuevamente
      </Button>
    </Empty>
  );
}
