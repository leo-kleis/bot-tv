import type * as React from 'react';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Dialog as DialogPrimitive } from '@animate-ui/react/primitives/radix-ui';

import { Button } from '@/components/ui/button';
import { XIcon } from 'lucide-react';

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

// The dialog enters in --duration-slow and leaves in --duration-moderate, overlay and content in step
// (MOT-020), not on Animate UI's spring and its 400 ms fade. Its blur jumps (no filter
// transition) and filter-none! keeps it from being painted (FLU-014, FND-011).
const DIALOG_OVERLAY_TRANSITION = {
  duration: MOTION_DURATION_MS.slow / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof DialogPrimitive.Overlay>['transition'];

const DIALOG_OVERLAY_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof DialogPrimitive.Overlay>['exitTransition'];

const DIALOG_CONTENT_TRANSITION = {
  duration: MOTION_DURATION_MS.slow / 1000,
  ease: [...MOTION_EASE.enter],
  filter: { duration: 0 },
} satisfies React.ComponentProps<typeof DialogPrimitive.Content>['transition'];

const DIALOG_CONTENT_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.exit],
  filter: { duration: 0 },
} satisfies React.ComponentProps<typeof DialogPrimitive.Content>['exitTransition'];

function DialogOverlay({
  className,
  transition = DIALOG_OVERLAY_TRANSITION,
  exitTransition = DIALOG_OVERLAY_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      transition={transition}
      exitTransition={exitTransition}
      className={cn('fixed inset-0 isolate z-50 bg-overlay/85', className)}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  transition = DIALOG_CONTENT_TRANSITION,
  exitTransition = DIALOG_CONTENT_EXIT_TRANSITION,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  const focus = useReturnFocus(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        transition={transition}
        exitTransition={exitTransition}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-125 -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-ring/25 bg-popover text-body text-popover-foreground shadow-lg filter-none! outline-none phone:w-[calc(100%-1.25rem)] short:max-h-[calc(100dvh-0.75rem)]',
          className
        )}
        {...focus}
        {...props}
      >
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-4 right-5 phone:top-2.5 phone:right-3 short:top-2"
              size="icon-sm"
            >
              <XIcon aria-hidden="true" />
              <span className="sr-only">Cerrar</span>
            </Button>
          </DialogPrimitive.Close>
        )}
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        'border-b border-foreground/6 bg-foreground/2 py-4.5 pr-14 pl-5.5 phone:py-3 phone:pl-3.5 short:py-2.5 short:pl-3.5',
        className
      )}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        'flex flex-wrap justify-end gap-2.5 border-t border-foreground/6 bg-foreground/2 px-5.5 py-3.5 phone:px-3 phone:py-2.5 short:px-3.5 short:py-2',
        className
      )}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('text-h3 font-bold', className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        'text-body text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
        className
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
