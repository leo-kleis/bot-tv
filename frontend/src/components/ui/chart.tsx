import type * as React from 'react';
import * as RechartsPrimitive from 'recharts';

import { cn } from '@/lib/utils';

const INITIAL_DIMENSION = { width: 320, height: 200 } as const;

/** Marco de un gráfico: tamaño, color de los ejes y nombre para lectores de pantalla. */
function ChartContainer({
  label,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'div'>, 'children'> & {
  /** Resumen de lo que muestra, con su dato principal. */
  label: string;
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>['children'];
}) {
  return (
    <div
      data-slot="chart"
      role="img"
      aria-label={label}
      className={cn(
        'w-full text-micro [&_.recharts-cartesian-axis-tick-value]:fill-muted-foreground [&_.recharts-label]:fill-muted-foreground [&_.recharts-layer]:outline-hidden [&_.recharts-sector]:outline-hidden [&_.recharts-surface]:outline-hidden',
        className
      )}
      {...props}
    >
      <RechartsPrimitive.ResponsiveContainer initialDimension={INITIAL_DIMENSION}>
        {children}
      </RechartsPrimitive.ResponsiveContainer>
    </div>
  );
}

const ChartTooltip = RechartsPrimitive.Tooltip;

/** Detalle del punto señalado: cada gráfico escribe su título y sus líneas. */
function ChartTooltipCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 rounded-sm border bg-popover/95 px-2.5 py-2 text-caption text-soft-foreground shadow-md">
      <div className="font-semibold text-foreground">{title}</div>
      {children}
    </div>
  );
}

export { ChartContainer, ChartTooltip, ChartTooltipCard };
