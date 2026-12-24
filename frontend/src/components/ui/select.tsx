import * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Select as SelectPrimitive } from '@animate-ui/react/primitives/radix-ui';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { ChevronDownIcon, CheckIcon, ChevronUpIcon } from 'lucide-react';

// The library makes the closing list inert while it fades out, so the focused option loses focus
// and it sits on the page body until Radix returns it at the end of the exit (about half a second).
// Focus goes back to the trigger of the list that held it on the next frame, once the list has let
// go of it (while the select is open its focus scope pulls focus back in).
function focusSelectTrigger() {
  const list = document.activeElement?.closest('[role="listbox"]');
  if (!list?.id) return;
  const trigger = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(list.id)}"]`);
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (!active || active === document.body || list.contains(active))
      trigger?.focus({ preventScroll: true });
  });
}

// By the end of the exit the person may already be somewhere else, writing: focus stays there.
function keepFocusOutsideSelect(event: Event) {
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest('[role="listbox"]'))
    event.preventDefault();
}

// While the list is open Radix hides the rest of the page with aria-hidden, with no dialog around
// it, so every focusable element of the page sits under aria-hidden (axe aria-hidden-focus). The
// list is not a modal dialog (focus stays in it until it closes): what it hid while open is shown
// again. What was hidden before it opened (the page behind a dialog that holds the select) stays.
function useSelectPageExposed(open: boolean) {
  React.useLayoutEffect(() => {
    if (!open) return;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const node = record.target;
        if (
          record.oldValue === null &&
          node instanceof Element &&
          node.hasAttribute('data-aria-hidden') &&
          node.getAttribute('aria-hidden') === 'true'
        )
          node.removeAttribute('aria-hidden');
      }
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-hidden'],
      attributeOldValue: true,
    });
    return () => observer.disconnect();
  }, [open]);
}

function Select({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  const [openState, setOpenState] = React.useState(defaultOpen);
  useSelectPageExposed(openProp ?? openState);
  return (
    <SelectPrimitive.Root
      data-slot="select"
      open={openProp}
      defaultOpen={defaultOpen}
      onOpenChange={open => {
        setOpenState(open);
        onOpenChange?.(open);
        if (!open) focusSelectTrigger();
      }}
      {...props}
    />
  );
}

function SelectGroup({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn('scroll-my-1 p-1', className)}
      {...props}
    />
  );
}

function SelectValue({ ...props }: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
  className,
  size = 'default',
  showIcon = true,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: 'sm' | 'default';
  showIcon?: boolean;
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "group/select flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-well py-2 pr-3 pl-4 text-body whitespace-nowrap shadow-well transition-colors select-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-placeholder:text-muted-foreground data-[size=default]:h-11 data-[size=sm]:h-8 data-[size=sm]:rounded-sm data-[size=sm]:bg-accent data-[size=sm]:pr-2.5 data-[size=sm]:pl-2.5 data-[size=sm]:text-body-sm data-[size=sm]:shadow-none **:data-[slot=select-value]:min-w-0 **:data-[slot=select-value]:truncate data-open:border-ring data-open:bg-secondary/70 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
      {showIcon && (
        <SelectPrimitive.Icon asChild>
          <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground transition-transform group-data-open/select:rotate-180 group-data-open/select:text-ring" />
        </SelectPrimitive.Icon>
      )}
    </SelectPrimitive.Trigger>
  );
}

// The list opens over --duration-moderate and closes over --duration-quick (MOT-020), not
// in Animate UI's 220 ms on a curve of its own. Its check mark draws in --duration-quick.
const SELECT_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof SelectPrimitive.Content>['transition'];

const SELECT_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof SelectPrimitive.Content>['exitTransition'];

const SELECT_CHECK_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof SelectPrimitive.ItemIndicator>['transition'];

function SelectContent({
  className,
  children,
  position = 'item-aligned',
  align = 'center',
  transition = SELECT_TRANSITION,
  exitTransition = SELECT_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <AnimateUIProvider reducedMotion="always">
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          data-slot="select-content"
          data-align-trigger={position === 'item-aligned'}
          transition={transition}
          exitTransition={exitTransition}
          onCloseAutoFocus={keepFocusOutsideSelect}
          className={cn(
            'relative z-50 max-h-(--radix-select-content-available-height) min-w-36 origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg filter-none! data-[align-trigger=true]:animate-none',
            position === 'popper' &&
              'data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1',
            className
          )}
          position={position}
          align={align}
          {...props}
        >
          <SelectScrollUpButton />
          <SelectPrimitive.Viewport
            data-position={position}
            className={cn(
              'data-[position=popper]:h-(--radix-select-trigger-height) data-[position=popper]:w-full data-[position=popper]:min-w-(--radix-select-trigger-width)',
              position === 'popper' && ''
            )}
          >
            {children}
          </SelectPrimitive.Viewport>
          <SelectScrollDownButton />
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </AnimateUIProvider>
  );
}

function SelectLabel({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn('px-1.5 py-1 text-caption text-muted-foreground filter-none!', className)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "relative flex w-full cursor-pointer items-center gap-1.5 rounded-sm py-2.5 pr-9 pl-3.5 text-body-sm text-soft-foreground outline-hidden filter-none! select-none focus:bg-ring/15 focus:text-foreground data-checked:bg-primary data-checked:font-semibold data-checked:text-primary-foreground data-checked:focus:bg-primary data-checked:focus:text-primary-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator transition={SELECT_CHECK_TRANSITION}>
          <CheckIcon className="pointer-events-none" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn('pointer-events-none -mx-1 my-1 h-px bg-border filter-none!', className)}
      {...props}
    />
  );
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronUpIcon />
    </SelectPrimitive.ScrollUpButton>
  );
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronDownIcon />
    </SelectPrimitive.ScrollDownButton>
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
