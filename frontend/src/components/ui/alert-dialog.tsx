import type * as React from 'react';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { AlertDialog as AlertDialogPrimitive } from '@animate-ui/react/primitives/radix-ui';

import { Button } from '@/components/ui/button';

function AlertDialog({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />;
}

function AlertDialogPortal({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Portal>) {
  return <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />;
}

// The dialog enters in --duration-slow and leaves in --duration-moderate, overlay and content in step
// (MOT-020), not on Animate UI's spring and its 400 ms fade. Its blur jumps (no filter
// transition) and filter-none! keeps it from being painted (FLU-014, FND-011).
const ALERT_DIALOG_OVERLAY_TRANSITION = {
  duration: MOTION_DURATION_MS.slow / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof AlertDialogPrimitive.Overlay>['transition'];

const ALERT_DIALOG_OVERLAY_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof AlertDialogPrimitive.Overlay>['exitTransition'];

const ALERT_DIALOG_CONTENT_TRANSITION = {
  duration: MOTION_DURATION_MS.slow / 1000,
  ease: [...MOTION_EASE.enter],
  filter: { duration: 0 },
} satisfies React.ComponentProps<typeof AlertDialogPrimitive.Content>['transition'];

const ALERT_DIALOG_CONTENT_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.exit],
  filter: { duration: 0 },
} satisfies React.ComponentProps<typeof AlertDialogPrimitive.Content>['exitTransition'];

function AlertDialogOverlay({
  className,
  transition = ALERT_DIALOG_OVERLAY_TRANSITION,
  exitTransition = ALERT_DIALOG_OVERLAY_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Overlay>) {
  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      transition={transition}
      exitTransition={exitTransition}
      className={cn('fixed inset-0 z-50 bg-overlay/85', className)}
      {...props}
    />
  );
}

function AlertDialogContent({
  className,
  onOverlayClick,
  transition = ALERT_DIALOG_CONTENT_TRANSITION,
  exitTransition = ALERT_DIALOG_CONTENT_EXIT_TRANSITION,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  /** Tocar fuera equivale a cancelar: la opción que no cambia nada. */
  onOverlayClick?: () => void;
}) {
  const focus = useReturnFocus(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay onClick={onOverlayClick} />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        transition={transition}
        exitTransition={exitTransition}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-100 -translate-x-1/2 -translate-y-1/2 flex-col items-center overflow-y-auto rounded-xl border bg-popover px-7 py-8 text-center text-popover-foreground shadow-lg filter-none! outline-none short:max-h-[calc(100dvh-1rem)] short:px-4.5 short:py-3.5',
          className
        )}
        {...focus}
        {...props}
      />
    </AlertDialogPortal>
  );
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn('text-h1 text-foreground short:text-h3', className)}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn('text-body text-balance text-soft-foreground short:text-body-sm', className)}
      {...props}
    />
  );
}

function AlertDialogCancel({
  className,
  variant = 'outline',
  size = 'default',
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel> &
  Pick<React.ComponentProps<typeof Button>, 'variant' | 'size'>) {
  return (
    <Button variant={variant} size={size} asChild>
      <AlertDialogPrimitive.Cancel
        data-slot="alert-dialog-cancel"
        className={cn(className)}
        {...props}
      />
    </Button>
  );
}

export {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
};
