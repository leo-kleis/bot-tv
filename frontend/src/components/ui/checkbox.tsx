import type * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Checkbox as CheckboxPrimitive } from '@animate-ui/react/primitives/radix-ui';
import { CheckIcon } from 'lucide-react';

// The check mark draws and erases in --duration-quick with the standard easing (MOT-020),
// not after Animate UI's 200 ms delay and over its 300 ms.
const CHECKBOX_INDICATOR_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof CheckboxPrimitive.Indicator>['transition'];

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer relative flex size-5 shrink-0 items-center justify-center rounded-sm border border-line bg-well shadow-well transition-colors after:absolute after:-inset-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-checked:border-control data-checked:bg-control data-checked:text-control-foreground',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        transition={CHECKBOX_INDICATOR_TRANSITION}
        exitTransition={CHECKBOX_INDICATOR_TRANSITION}
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <CheckIcon />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
