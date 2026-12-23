import type * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Progress as ProgressPrimitive } from '@animate-ui/react/primitives/radix-ui';

// The value as said in es-CL, "45 %" (FLU-003); Radix would say "45%".
const PERCENT = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });
function progressValueLabel(value: number, max: number): string {
  return `${PERCENT.format((value / max) * 100)} %`;
}

// The bar moves to a new value in --duration-quick with the standard easing (MOT-020),
// not on Animate UI's spring; under reduced motion it jumps.
const PROGRESS_INDICATOR_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof ProgressPrimitive.Indicator>['transition'];

function Progress({
  className,
  value,
  getValueLabel = progressValueLabel,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      getValueLabel={getValueLabel}
      className={cn(
        'relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-secondary',
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        transition={PROGRESS_INDICATOR_TRANSITION}
        className="size-full flex-1 bg-control"
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
