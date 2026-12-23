import type * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Tooltip as TooltipPrimitive } from '@animate-ui/react/primitives/radix-ui';

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

function Tooltip({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

function TooltipTrigger({
  onFocus,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      onFocus={event => {
        onFocus?.(event);
        // Al abrir un panel con el mouse, el foco va a su botón de cerrar: ahí no debe aparecer.
        if (!event.currentTarget.matches(':focus-visible')) event.preventDefault();
      }}
      {...props}
    />
  );
}

// Tooltips show often: in over --duration-quick, out over --duration-fast (MOT-020, MOT-005,
// MOT-020), not on Animate UI's spring.
const TOOLTIP_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof TooltipPrimitive.Content>['transition'];

const TOOLTIP_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.fast / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof TooltipPrimitive.Content>['exitTransition'];

function TooltipContent({
  className,
  sideOffset = 8,
  children,
  transition = TOOLTIP_TRANSITION,
  exitTransition = TOOLTIP_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        transition={transition}
        exitTransition={exitTransition}
        className={cn(
          'z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-sm border bg-card px-2.5 py-1.5 text-center text-caption font-medium text-foreground shadow-md has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm',
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2 translate-y-[calc(-50%_-_1px)] rotate-45 border-r border-b bg-card fill-card" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
