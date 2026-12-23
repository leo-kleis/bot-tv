import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { EmptyState, ErrorState } from '@/components/view-states';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { CARD_CLASS, CHART_EMPTY_HEIGHT_CLASS, CHART_HEIGHT_CLASS } from './layout';

interface ChartCardProps {
  icon: LucideIcon;
  /** Color del icono: una clase `text-*` del tema. */
  iconClassName: string;
  title: string;
  subtitle: string;
  hint?: string;
  /** A la derecha del título: un selector. */
  control?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Marco común de un gráfico: icono, título, subtítulo y cuerpo. */
export function ChartCard({
  icon: Icon,
  iconClassName,
  title,
  subtitle,
  hint,
  control,
  className,
  children,
}: ChartCardProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        CARD_CLASS,
        'flex flex-col gap-3 p-4 short:gap-1.5 short:px-2.5 short:py-2',
        className
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Icon aria-hidden="true" className={cn('size-4 shrink-0', iconClassName)} />
          <div>
            <h2 id={titleId} className="text-body leading-[1.2] font-bold short:text-caption">
              {title}
            </h2>
            <span className="mt-0.5 block text-micro text-muted-foreground">{subtitle}</span>
            {hint && (
              <span className="mt-0.5 inline-flex text-micro leading-[1.3] font-medium text-muted-foreground">
                {hint}
              </span>
            )}
          </div>
        </div>
        {control && <div className="ml-auto min-w-28 shrink-0">{control}</div>}
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3">{children}</div>
    </section>
  );
}

interface ChartBodyProps {
  pending: boolean;
  error: Error | null;
  onRetry: () => void;
  empty: boolean;
  emptyIcon: LucideIcon;
  emptyText: string;
  children: ReactNode;
}

/** Los tres estados de un gráfico: cargando, con error y sin datos. */
export function ChartBody({
  pending,
  error,
  onRetry,
  empty,
  emptyIcon,
  emptyText,
  children,
}: ChartBodyProps) {
  if (pending) {
    return <Skeleton aria-hidden="true" className={cn('w-full', CHART_HEIGHT_CLASS)} />;
  }
  if (error) return <ErrorState message={error.message} onRetry={onRetry} />;
  if (empty) {
    return (
      <div className={cn('rounded-sm border border-dashed border-line', CHART_EMPTY_HEIGHT_CLASS)}>
        <EmptyState icon={emptyIcon}>{emptyText}</EmptyState>
      </div>
    );
  }
  return children;
}

/** Una línea del tooltip: el color de la serie y su texto. */
export function TooltipLine({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      {color && (
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-[2px]"
          style={{ backgroundColor: color }}
        />
      )}
      {children}
    </div>
  );
}
