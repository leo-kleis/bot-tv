import { cn } from '@/lib/utils';

const NO_VALUE = '—';

/** La fila de cifras de un resumen. */
export const STATS_CLASS =
  'flex appear-children gap-3 [--appear-from:1] @max-[450px]:gap-2 short:gap-2';

export function Stat({
  value,
  label,
  className,
}: {
  /** Sin dato, una raya. */
  value: string | number | undefined;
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
        {value ?? NO_VALUE}
      </div>
      <div className="mt-1 text-caption text-muted-foreground @max-[450px]:text-micro short:text-micro">
        {label}
      </div>
    </div>
  );
}
