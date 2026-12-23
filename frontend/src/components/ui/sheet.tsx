import type * as React from 'react';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Dialog as SheetPrimitive } from '@animate-ui/react/primitives/radix-ui';

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({ ...props }: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

// The sheet slides in over --duration-slow and out over --duration-moderate, its overlay in step
// (MOT-020), not in Animate UI's 400 ms on a curve of its own. The panel stays opaque while it
// moves (`motion-safe:opacity-100!`): the library's fade would mix its text with the page. Under
// reduced motion it only fades.
const SHEET_OVERLAY_TRANSITION = {
  duration: MOTION_DURATION_MS.slow / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof SheetPrimitive.Overlay>['transition'];

const SHEET_OVERLAY_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof SheetPrimitive.Overlay>['exitTransition'];

const SHEET_CONTENT_TRANSITION = {
  duration: MOTION_DURATION_MS.slow / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof SheetPrimitive.Content>['transition'];

const SHEET_CONTENT_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof SheetPrimitive.Content>['exitTransition'];

function SheetOverlay({
  className,
  transition = SHEET_OVERLAY_TRANSITION,
  exitTransition = SHEET_OVERLAY_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      transition={transition}
      exitTransition={exitTransition}
      className={cn('fixed inset-0 z-50 bg-overlay/72', className)}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  size = 'default',
  transition = SHEET_CONTENT_TRANSITION,
  exitTransition = SHEET_CONTENT_EXIT_TRANSITION,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  size?: 'default' | 'narrow';
}) {
  const focus = useReturnFocus(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        // Con el lado, entra deslizándose desde ahí; sin él, gira como una ventana central.
        data-side="right"
        transition={transition}
        exitTransition={exitTransition}
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex h-full flex-col border-l bg-popover bg-clip-padding text-body text-popover-foreground shadow-lg outline-none motion-safe:opacity-100!',
          size === 'narrow'
            ? // Bajo la cabecera, donde se muestran los avisos.
              'top-(--header-height) h-auto w-67.5 rounded-tl-xl border-t tablet:top-[calc(var(--header-height)+var(--tabs-height))]'
            : 'w-full tablet:w-[min(65%,600px)] desktop:w-[min(65%,600px)]',
          className
        )}
        {...focus}
        {...props}
      >
        {children}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('flex flex-col gap-0.5 p-4', className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn('font-heading text-h4 font-medium text-foreground', className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-body text-muted-foreground', className)}
      {...props}
    />
  );
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetDescription };
