import * as React from 'react';
import { flushSync } from 'react-dom';
import { cn, MOTION_DURATION_MS, MOTION_EASE } from '@/lib/utils';
import { DropdownMenu as DropdownMenuPrimitive } from '@animate-ui/react/primitives/radix-ui';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { CheckIcon, ChevronRightIcon } from 'lucide-react';

// Non-modal by default. A modal menu hides the rest of the page with aria-hidden while it is open,
// with no dialog around it, so every focusable element of the page sits under aria-hidden (axe
// aria-hidden-focus). Pass modal for a menu that must block the page. Focus (A11Y-032): Escape, a
// choice or a click outside on nothing focusable return it to the button as soon as the menu
// closes, not after its exit animation; Tab and Shift+Tab close the menu and move on as from the
// button (WAI-ARIA APG menu button), where Radix would keep Tab inside the menu.
interface DropdownMenuFocus {
  modal: boolean;
  close: () => void;
  trigger: React.RefObject<HTMLElement | null>;
  setTrigger: (node: HTMLElement | null) => void;
}
const DropdownMenuFocusContext = React.createContext<DropdownMenuFocus | null>(null);
const DROPDOWN_MENU_TABBABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, [contenteditable]:not([contenteditable="false"]), [tabindex]';

// The stops Tab reaches, outside any open menu and Radix's focus guards. The page that a modal
// menu or dialog hides (data-aria-hidden) still counts: it is shown again as the menu closes.
function dropdownMenuTabbables(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(DROPDOWN_MENU_TABBABLE)).filter(
    element =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      !element.closest(
        "[inert], [aria-hidden='true']:not([data-aria-hidden]), [data-radix-menu-content], [data-radix-focus-guard]"
      ) &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden'
  );
}

// Where Tab (or Shift+Tab) goes from the menu button: the next (or previous) stop of the page, or
// of the dialog that holds the button, which loops as the dialog's focus trap does.
function dropdownMenuTabFrom(trigger: HTMLElement, back: boolean) {
  const dialog = trigger.closest('[role="dialog"], [role="alertdialog"]');
  const stops = dropdownMenuTabbables(dialog ?? document.body).filter(
    element => element === trigger || !trigger.contains(element)
  );
  const at = stops.indexOf(trigger);
  const before =
    at >= 0
      ? stops.slice(0, at)
      : stops.filter(element =>
          Boolean(trigger.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING)
        );
  const after = at >= 0 ? stops.slice(at + 1) : stops.slice(before.length);
  const next = back
    ? (before.at(-1) ?? (dialog ? stops.at(-1) : undefined))
    : (after[0] ?? (dialog ? stops[0] : undefined));
  return next ?? trigger;
}

function DropdownMenu({
  open: openProp,
  defaultOpen = false,
  modal = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  const [openState, setOpenState] = React.useState(defaultOpen);
  const open = openProp ?? openState;
  const triggerRef = React.useRef<HTMLElement | null>(null);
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
    if (next) {
      // Reopened while its exit still plays (Animate UI keeps a menu on screen about 0.5 s after
      // a radio or check pick), the menu is still mounted, so Radix does not move focus into it
      // as it does on mount. Focusing the menu here lets Radix's roving focus take it to an item,
      // as on a fresh open (MOT-005, A11Y-032).
      requestAnimationFrame(() => {
        const id = triggerRef.current?.id;
        const content = id
          ? document.querySelector<HTMLElement>(
              `[data-slot=dropdown-menu-content][aria-labelledby="${CSS.escape(id)}"]`
            )
          : null;
        if (content && !content.contains(document.activeElement))
          content.focus({ preventScroll: true });
      });
      return;
    }
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        active.closest('[data-slot=dropdown-menu-content]')
      )
        triggerRef.current?.focus({ preventScroll: true });
    });
  }
  const changeOpenRef = React.useRef(changeOpen);
  React.useLayoutEffect(() => {
    changeOpenRef.current = changeOpen;
  });
  const focus = React.useMemo<DropdownMenuFocus>(
    () => ({
      modal,
      close: () => changeOpenRef.current(false),
      trigger: triggerRef,
      setTrigger: node => {
        triggerRef.current = node;
      },
    }),
    [modal]
  );
  return (
    <DropdownMenuFocusContext value={focus}>
      <DropdownMenuPrimitive.Root
        data-slot="dropdown-menu"
        open={open}
        onOpenChange={changeOpen}
        modal={modal}
        {...props}
      />
    </DropdownMenuFocusContext>
  );
}

function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  return <DropdownMenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />;
}

function DropdownMenuTrigger({
  ref,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  const setTrigger = React.useContext(DropdownMenuFocusContext)?.setTrigger;
  const triggerRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      setTrigger?.(node);
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [setTrigger, ref]
  );
  return (
    <DropdownMenuPrimitive.Trigger data-slot="dropdown-menu-trigger" ref={triggerRef} {...props} />
  );
}

// A menu (and a submenu) opens over --duration-moderate and closes over --duration-quick (MOT-020),
// not in Animate UI's 220 ms on a curve of its own. Its check marks draw, and glide
// between radio items, in --duration-quick with the standard easing, not in 300 ms.
const DROPDOWN_MENU_TRANSITION = {
  duration: MOTION_DURATION_MS.moderate / 1000,
  ease: [...MOTION_EASE.enter],
} satisfies React.ComponentProps<typeof DropdownMenuPrimitive.Content>['transition'];

const DROPDOWN_MENU_EXIT_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.exit],
} satisfies React.ComponentProps<typeof DropdownMenuPrimitive.Content>['exitTransition'];

const DROPDOWN_MENU_CHECK_TRANSITION = {
  duration: MOTION_DURATION_MS.quick / 1000,
  ease: [...MOTION_EASE.standard],
} satisfies React.ComponentProps<typeof DropdownMenuPrimitive.ItemIndicator>['transition'];

function DropdownMenuContent({
  className,
  align = 'start',
  sideOffset = 4,
  onFocusCapture,
  onKeyDownCapture,
  onCloseAutoFocus,
  transition = DROPDOWN_MENU_TRANSITION,
  exitTransition = DROPDOWN_MENU_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  const focus = React.useContext(DropdownMenuFocusContext);
  // Tab and Shift+Tab, also from a submenu (its keys pass through here first), close the menu and
  // move focus on as from the button. A non-modal menu closes as focus leaves it; a modal one traps
  // focus while it is open, so it closes first.
  function leaveWithTab(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDownCapture?.(event);
    const trigger = focus?.trigger.current;
    if (
      event.defaultPrevented ||
      !focus ||
      !trigger?.isConnected ||
      event.key !== 'Tab' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    event.preventDefault();
    const next = dropdownMenuTabFrom(trigger, event.shiftKey);
    if (focus.modal) flushSync(focus.close);
    next.focus();
    focus.close();
  }
  // Radix moves focus to the button of a modal menu once its exit animation ends, wherever Tab
  // took it; focus goes back only when it is lost (on the page body or in the closing menu).
  function keepFocus(event: Event) {
    onCloseAutoFocus?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault();
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('[data-slot=dropdown-menu-content]'))
      focus?.trigger.current?.focus({ preventScroll: true });
  }
  return (
    <AnimateUIProvider reducedMotion="always">
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          data-slot="dropdown-menu-content"
          sideOffset={sideOffset}
          align={align}
          onKeyDownCapture={leaveWithTab}
          onCloseAutoFocus={focus?.modal ? keepFocus : onCloseAutoFocus}
          onFocusCapture={event => {
            onFocusCapture?.(event);
            // The library returns focus as soon as the menu starts to close. With the pointer over
            // the closing menu, Radix then reads it as leaving or moving over an item and focuses
            // the menu or the item again; the menu unmounts and focus falls to the page body. A
            // closed menu that takes focus gives it back to where it came from, or to its button.
            const content = event.currentTarget;
            if (content.dataset.state !== 'closed') return;
            const from = event.relatedTarget;
            const back =
              from instanceof HTMLElement && !content.contains(from)
                ? from
                : document.getElementById(content.getAttribute('aria-labelledby') ?? '');
            back?.focus({ preventScroll: true });
          }}
          transition={transition}
          exitTransition={exitTransition}
          className={cn(
            'z-50 max-h-(--radix-dropdown-menu-content-available-height) w-(--radix-dropdown-menu-trigger-width) min-w-32 origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg filter-none! data-[state=closed]:overflow-hidden',
            className
          )}
          {...props}
        />
      </DropdownMenuPrimitive.Portal>
    </AnimateUIProvider>
  );
}

function DropdownMenuGroup({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuItem({
  className,
  inset,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean;
  variant?: 'default' | 'destructive';
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/dropdown-menu-item relative flex cursor-pointer items-center gap-2.5 rounded-sm px-3 py-2 text-body-sm font-medium outline-hidden filter-none! select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
        className
      )}
      {...props}
    />
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-body outline-hidden filter-none! select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      checked={checked}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-checkbox-item-indicator"
      >
        <DropdownMenuPrimitive.ItemIndicator transition={DROPDOWN_MENU_CHECK_TRANSITION}>
          <CheckIcon />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  );
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return <DropdownMenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />;
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-body outline-hidden filter-none! select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <DropdownMenuPrimitive.ItemIndicator transition={DROPDOWN_MENU_CHECK_TRANSITION}>
          <CheckIcon />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  );
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        'px-1.5 py-1 text-caption font-medium text-muted-foreground filter-none! data-inset:pl-7',
        className
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn('-mx-1 my-1 h-px bg-border filter-none!', className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        'ml-auto text-caption tracking-widest text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground',
        className
      )}
      {...props}
    />
  );
}

function DropdownMenuSub({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-body outline-hidden filter-none! select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto" />
    </DropdownMenuPrimitive.SubTrigger>
  );
}

function DropdownMenuSubContent({
  className,
  transition = DROPDOWN_MENU_TRANSITION,
  exitTransition = DROPDOWN_MENU_EXIT_TRANSITION,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.SubContent
      data-slot="dropdown-menu-sub-content"
      transition={transition}
      exitTransition={exitTransition}
      className={cn(
        'z-50 min-w-[96px] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 filter-none!',
        className
      )}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
