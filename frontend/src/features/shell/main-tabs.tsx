import { type KeyboardEvent, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { Tip } from '@/components/tip';
import { ViewLink } from '@/components/view-link';
import { useOnlyBot } from '@/hooks/use-only-bot';
import { useScreen } from '@/hooks/use-screen';
import { PATHS, viewOf } from '@/lib/paths';
import { cn } from '@/lib/utils';
import { changeView } from '@/lib/view-change';
import { useLive } from '@/live';

import { MAIN_TABS, type MainTab } from './tabs';

const MAX_BADGE = 99;

/** Pestaña a la que lleva una tecla, contando desde la enfocada; null si la tecla no navega. */
function targetTab(tabs: readonly MainTab[], key: string, focused: number): MainTab | null {
  const last = tabs.length - 1;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return tabs[focused >= last ? 0 : focused + 1] ?? null;
    case 'ArrowLeft':
    case 'ArrowUp':
      return tabs[focused <= 0 ? last : focused - 1] ?? null;
    case 'Home':
      return tabs[0] ?? null;
    case 'End':
      return tabs[last] ?? null;
    default:
      return null;
  }
}

/** Barra de vistas: arriba en tablet y escritorio, al pie en teléfono, a la izquierda en horizontal. */
export function MainTabs() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const screen = useScreen();
  const isOnline = useLive(state => state.stream.online);
  const unread = useLive(state => state.followers.unread);
  const links = useRef(new Map<string, HTMLAnchorElement>());

  // El reproductor necesita un ancho que el teléfono no tiene.
  const hasStream = screen === 'tablet' || screen === 'desktop';
  const tabs = MAIN_TABS.filter(tab => tab.path !== PATHS.stream || hasStream);
  const isOnlyBot = useOnlyBot();
  const blockedReason = (tab: MainTab): string | null => {
    if (isOnlyBot && tab.path !== PATHS.chat) return 'Falta conectar tu cuenta de Streamer';
    return tab.path === PATHS.stream && !isOnline ? 'El canal está offline' : null;
  };
  const enabled = tabs.filter(tab => blockedReason(tab) === null);
  // Fuera de las pestañas (Configuración), Tab entra por la primera.
  const entryPath = enabled.find(tab => tab.path === viewOf(pathname))?.path ?? enabled[0]?.path;

  function handleKeyDown(event: KeyboardEvent): void {
    const focused = enabled.findIndex(
      tab => links.current.get(tab.path) === document.activeElement
    );
    const target = targetTab(enabled, event.key, focused);
    if (!target) return;
    event.preventDefault();
    links.current.get(target.path)?.focus();
    changeView(() => void navigate(target.path));
  }

  return (
    <nav
      aria-label="Vistas"
      className="z-10 border-b bg-panel/96 [grid-area:tabs] phone:border-t phone:border-b-0 phone:pb-[env(safe-area-inset-bottom)] short:border-r short:border-b-0"
    >
      <div
        role="tablist"
        aria-label="Navegación principal"
        aria-orientation={screen === 'short' ? 'vertical' : 'horizontal'}
        className="flex h-(--tabs-height) short:h-full short:flex-col short:gap-1 short:pt-2"
        onKeyDown={handleKeyDown}
      >
        {tabs.map(tab => {
          const isActive = tab.path === viewOf(pathname);
          const blocked = blockedReason(tab);
          const Icon = tab.icon;
          const content = (
            <>
              <Icon
                aria-hidden="true"
                className={cn(
                  'size-5.5 transition-[color,translate] duration-(--duration-slow) short:size-5 slim:size-5',
                  isActive && '-translate-y-px text-ring'
                )}
              />
              {tab.path === PATHS.community && unread > 0 && (
                <span className="absolute top-1 left-[calc(50%+4px)] inline-flex h-3.75 min-w-3.75 items-center justify-center rounded-[5px] bg-event-sub px-1 text-micro font-bold text-background slim:top-0.5">
                  {unread > MAX_BADGE ? `${MAX_BADGE}+` : unread}
                  <span className="sr-only"> novedades</span>
                </span>
              )}
              <span className="max-w-full truncate text-caption leading-tight font-semibold">
                {tab.label}
              </span>
            </>
          );
          const className = cn(
            'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-muted-foreground -outline-offset-2 transition-[color,scale] [transition-duration:var(--duration-slow),var(--duration-fast)] select-none short:flex-none short:py-2.5 slim:gap-0.5 slim:px-0.5 slim:py-1.5',
            'after:absolute after:inset-x-1/4 after:bottom-0 after:h-0.75 after:scale-x-50 after:rounded-t-sm after:bg-ring after:opacity-0 after:transition-[opacity,scale] after:duration-(--duration-slow) short:after:inset-x-auto short:after:inset-y-1/5 short:after:right-0 short:after:h-auto short:after:w-0.75 short:after:rounded-t-none short:after:rounded-l-sm',
            isActive && 'text-highlight after:scale-x-100 after:opacity-100',
            blocked ? 'cursor-not-allowed opacity-30' : 'active:scale-[0.96]'
          );

          if (blocked) {
            return (
              <Tip key={tab.path} label={blocked}>
                <span
                  role="tab"
                  aria-selected="false"
                  aria-disabled="true"
                  tabIndex={-1}
                  className={className}
                >
                  {content}
                </span>
              </Tip>
            );
          }
          return (
            <ViewLink
              key={tab.path}
              ref={node => {
                if (node) links.current.set(tab.path, node);
                else links.current.delete(tab.path);
              }}
              to={tab.path}
              role="tab"
              aria-selected={isActive}
              aria-controls="vista"
              tabIndex={tab.path === entryPath ? 0 : -1}
              className={className}
            >
              {content}
            </ViewLink>
          );
        })}
      </div>
    </nav>
  );
}
