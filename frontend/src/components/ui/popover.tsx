import * as React from 'react';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { Popover as PopoverPrimitive } from '@animate-ui/react/primitives/radix-ui';

// A non-modal popover lets Tab leave it, and focus never stays in a closing panel or falls to the
// page (A11Y-055). Radix loops Tab inside every popover, keeps focus in the panel until the exit
// animation ends (also under reduced motion) and, after an outside click, leaves it on the body.
// The parts share the trigger, what had focus on open, the panel and a way to close.
interface PopoverFocus {
  modal: boolean;
  close: () => void;
  trigger: React.RefObject<HTMLElement | null>;
  opener: React.RefObject<HTMLElement | null>;
  panel: React.RefObject<HTMLElement | null>;
  setTrigger: (node: HTMLElement | null) => void;
  setPanel: (node: HTMLElement | null) => void;
}
const PopoverFocusContext = React.createContext<PopoverFocus | null>(null);

function popoverSetRef<T>(ref: React.Ref<T> | undefined, node: T) {
  if (typeof ref === 'function') ref(node);
  else if (ref) ref.current = node;
}

const POPOVER_TABBABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, [contenteditable]:not([contenteditable="false"]), [tabindex]';

function popoverTabbables(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(POPOVER_TABBABLE)).filter(
    element =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      !element.closest("[inert], [aria-hidden='true']") &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden'
  );
}

// Where focus goes back: the trigger, or what had focus when a popover without one opened.
function popoverReturnTarget(focus: PopoverFocus): HTMLElement | null {
  const target = focus.trigger.current ?? focus.opener.current;
  return target?.isConnected ? target : null;
}

// Focus is lost while it sits in the panel or fell to the page body.
function popoverFocusLost(focus: PopoverFocus): boolean {
  const active = document.activeElement;
  return !active || active === document.body || Boolean(focus.panel.current?.contains(active));
}

function Popover({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = false,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const [openState, setOpenState] = React.useState(defaultOpen);
  const open = openProp ?? openState;
  const trigger = React.useRef<HTMLElement | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  const panel = React.useRef<HTMLElement | null>(null);
  // Leaving with Tab closes, and Radix closes again on the focus outside: one call reaches you.
  const closingRef = React.useRef(false);
  function changeOpen(next: boolean) {
    if (!next) {
      if (closingRef.current) return;
      closingRef.current = true;
      queueMicrotask(() => {
        closingRef.current = false;
      });
    }
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  }
  const changeOpenRef = React.useRef(changeOpen);
  React.useLayoutEffect(() => {
    changeOpenRef.current = changeOpen;
  });
  const focus = React.useMemo<PopoverFocus>(
    () => ({
      modal,
      close: () => changeOpenRef.current(false),
      trigger,
      opener,
      panel,
      setTrigger: node => {
        trigger.current = node;
      },
      setPanel: node => {
        panel.current = node;
      },
    }),
    [modal]
  );
  // Closed (Escape, an outside click, a choice made in the panel), focus goes back at once, not
  // after the exit animation; a click that landed on something focusable keeps it.
  const wasOpenRef = React.useRef(open);
  React.useLayoutEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        const active = document.activeElement;
        opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
      }
      wasOpenRef.current = true;
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    const frame = requestAnimationFrame(() => {
      if (popoverFocusLost(focus)) popoverReturnTarget(focus)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, focus]);
  return (
    <PopoverFocusContext value={focus}>
      <PopoverPrimitive.Root
        data-slot="popover"
        open={open}
        onOpenChange={changeOpen}
        modal={modal}
        {...props}
      />
    </PopoverFocusContext>
  );
}

function PopoverTrigger({ ref, ...props }: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  const setTrigger = React.useContext(PopoverFocusContext)?.setTrigger;
  const triggerRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      setTrigger?.(node);
      popoverSetRef(ref, node);
    },
    [setTrigger, ref]
  );
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" ref={triggerRef} {...props} />;
}

// A small surface: in over --duration-moderate, out over --duration-quick (MOT-020),
// not on Animate UI's spring.
const POPOVER_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof PopoverPrimitive.Content>['transition'];

const POPOVER_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof PopoverPrimitive.Content>['exitTransition'];

function PopoverContent({
  className,
  align = 'center',
  sideOffset = 4,
  ref,
  onKeyDown,
  onCloseAutoFocus,
  transition = POPOVER_TRANSITION,
  exitTransition = POPOVER_EXIT_TRANSITION,
  container,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & {
  /** Dónde se dibuja. Dentro de una ventana, un elemento suyo: fuera de ella no se podría desplazar. */
  container?: HTMLElement | null;
}) {
  const focus = React.useContext(PopoverFocusContext);
  const setPanel = focus?.setPanel;
  const panelRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      setPanel?.(node);
      popoverSetRef(ref, node);
    },
    [setPanel, ref]
  );
  // Tab past the last field, or Shift+Tab before the first, leaves a non-modal popover and closes
  // it: forward to what follows the trigger, back to the trigger (A11Y-055).
  function leaveWithTab(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    if (
      event.defaultPrevented ||
      !focus ||
      focus.modal ||
      event.key !== 'Tab' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const content = event.currentTarget;
    const inside = popoverTabbables(content);
    const active = document.activeElement;
    const atEdge = event.shiftKey
      ? inside.length === 0 || active === inside[0] || active === content
      : inside.length === 0 || active === inside.at(-1);
    if (!atEdge) return;
    event.preventDefault();
    const from = popoverReturnTarget(focus);
    const next =
      event.shiftKey || !from
        ? from
        : (popoverTabbables(document.body).find(
            element =>
              !content.contains(element) &&
              !from.contains(element) &&
              Boolean(from.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
          ) ?? from);
    next?.focus();
    focus.close();
  }
  // Focus went back when the popover closed (above); Radix would move it again once the exit
  // animation ends, taking it from wherever the person went in the meantime.
  function keepFocus(event: Event) {
    onCloseAutoFocus?.(event);
    if (event.defaultPrevented || !focus) return;
    event.preventDefault();
    if (popoverFocusLost(focus)) popoverReturnTarget(focus)?.focus({ preventScroll: true });
  }
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        ref={panelRef}
        onKeyDown={leaveWithTab}
        onCloseAutoFocus={keepFocus}
        align={align}
        sideOffset={sideOffset}
        transition={transition}
        exitTransition={exitTransition}
        className={cn(
          'z-50 flex w-72 max-w-(--radix-popover-content-available-width) origin-(--radix-popover-content-transform-origin) flex-col gap-2.5 rounded-xl border bg-popover p-4 text-body-sm text-popover-foreground shadow-lg outline-hidden filter-none!',
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

function PopoverAnchor({ ...props }: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

function PopoverHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="popover-header"
      className={cn('flex flex-col gap-0.5 text-body', className)}
      {...props}
    />
  );
}

function PopoverTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <div data-slot="popover-title" className={cn('font-medium', className)} {...props} />;
}

function PopoverDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="popover-description"
      className={cn('text-muted-foreground', className)}
      {...props}
    />
  );
}

export {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
