import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Tabs as TabsPrimitive } from '@animate-ui/react/primitives/radix-ui';

function Tabs({
  className,
  orientation = 'horizontal',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn('group/tabs flex gap-2 data-horizontal:flex-col', className)}
      {...props}
    />
  );
}

const tabsListVariants = cva('group/tabs-list flex text-muted-foreground', {
  variants: {
    variant: {
      /** Botones sueltos, para cambiar cómo se ve un mismo contenido. */
      default: 'flex-wrap gap-1.5',
      /** Franja completa, para las secciones de un panel lateral. */
      line: 'w-full border-b border-line-soft bg-panel',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

// The sliding indicator glides to the selected tab in --duration-quick with the standard easing
// (MOT-020, MOT-005): Animate UI's own spring runs for about 500 ms. Under reduced motion
// the library moves it at once (FLU-014).
const TAB_INDICATOR_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof TabsPrimitive.List>['transition'];

function TabsList({
  className,
  variant = 'default',
  transition = TAB_INDICATOR_TRANSITION,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      transition={transition}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 data-active:font-semibold data-active:text-highlight [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        'group-data-[variant=default]/tabs-list:min-h-9 group-data-[variant=default]/tabs-list:rounded-sm group-data-[variant=default]/tabs-list:border group-data-[variant=default]/tabs-list:border-line group-data-[variant=default]/tabs-list:bg-secondary group-data-[variant=default]/tabs-list:px-3 group-data-[variant=default]/tabs-list:py-1.5 group-data-[variant=default]/tabs-list:text-micro group-data-[variant=default]/tabs-list:font-medium group-data-[variant=default]/tabs-list:-outline-offset-1 group-data-[variant=default]/tabs-list:hover:bg-accent group-data-[variant=default]/tabs-list:data-active:border-ring group-data-[variant=default]/tabs-list:data-active:bg-accent phone:group-data-[variant=default]/tabs-list:min-h-11 short:group-data-[variant=default]/tabs-list:min-h-7',
        'group-data-[variant=line]/tabs-list:min-h-9 group-data-[variant=line]/tabs-list:flex-1 group-data-[variant=line]/tabs-list:px-2 group-data-[variant=line]/tabs-list:py-2.5 group-data-[variant=line]/tabs-list:text-caption group-data-[variant=line]/tabs-list:-outline-offset-2 group-data-[variant=line]/tabs-list:hover:bg-secondary group-data-[variant=line]/tabs-list:data-active:bg-secondary group-data-[variant=line]/tabs-list:data-active:shadow-[inset_0_-2px_0_var(--ring)] phone:group-data-[variant=line]/tabs-list:min-h-11 phone:group-data-[variant=line]/tabs-list:flex-auto phone:group-data-[variant=line]/tabs-list:[&_svg]:hidden',
        className
      )}
      {...props}
    />
  );
}

// Animate UI animates the min-height and max-height of the panel for 450 ms on every switch, which
// lays out the page under the tabs on each frame (FLU-014). `height` with no duration turns that
// glide off. The fade takes the motion tokens instead of the library's own 300 ms and 150 ms
// (MOT-005, MOT-020): the new panel enters in --duration-quick, the old one leaves in --duration-fast.
const TAB_PANEL_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.enter],
  height: { duration: 0 },
} satisfies React.ComponentProps<typeof TabsPrimitive.Content>['transition'];

const TAB_PANEL_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.fast / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof TabsPrimitive.Content>['exitTransition'];

function TabsContent({
  className,
  transition = TAB_PANEL_TRANSITION,
  exitTransition = TAB_PANEL_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      transition={transition}
      exitTransition={exitTransition}
      className={cn(
        'flex-1 rounded-md text-body filter-none! [&_*:not([data-slot=tabs-content]_:not(:only-child):not([data-slot=tabs-content]):not(:has([data-slot=tabs-content]))_*)]:filter-none!',
        className
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
