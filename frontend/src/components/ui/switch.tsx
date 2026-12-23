import type * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Switch as SwitchPrimitive } from '@animate-ui/react/primitives/radix-ui';

// The thumb moves in --duration-quick with the standard easing (MOT-020), not on
// Animate UI's spring.
const SWITCH_THUMB_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof SwitchPrimitive.Thumb>['transition'];

function Switch({
  className,
  size = 'default',
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & {
  size?: 'sm' | 'default';
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        'peer group/switch relative inline-flex shrink-0 items-center rounded-full border border-transparent group-has-[:focus-visible]/field-label:border-transparent group-has-[:focus-visible]/field-label:ring-0 after:absolute after:-inset-x-3 after:-inset-y-2 aria-invalid:border-destructive data-[size=default]:h-6 data-[size=default]:w-10.5 data-[size=sm]:h-[14px] data-[size=sm]:w-[24px] data-checked:bg-control data-unchecked:border-line data-unchecked:bg-foreground/6 data-disabled:cursor-not-allowed data-disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        transition={SWITCH_THUMB_TRANSITION}
        className="pointer-events-none block rounded-full bg-background ring-0 group-data-[size=default]/switch:size-4.5 group-data-[size=sm]/switch:size-3 data-checked:bg-foreground group-data-[size=default]/switch:data-checked:translate-x-5 group-data-[size=sm]/switch:data-checked:translate-x-[calc(100%-2px)] data-unchecked:bg-soft-foreground group-data-[size=default]/switch:data-unchecked:translate-x-0.5 group-data-[size=sm]/switch:data-unchecked:translate-x-0"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
