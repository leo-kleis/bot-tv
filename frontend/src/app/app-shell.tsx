import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router';

import { accountsQuery } from '@/api/accounts';
import { sessionQuery } from '@/api/session';
import { LoadingState } from '@/components/view-states';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ExitGuard, Header, MainTabs, Toaster, useClipShortcut } from '@/features/shell';
import { StreamEditor } from '@/features/stream';
import { useScreen } from '@/hooks/use-screen';
import { leaveTo } from '@/lib/leave';
import { ENTRY_PATHS, PATHS, SETTINGS_PATHS, viewOf } from '@/lib/paths';
import { announceViewShown } from '@/lib/view-change';
import { dispatch, useLive } from '@/live';

import { preloadViews } from './views';

const TOOLTIP_DELAY_MS = 350;
/** Deja pasar primero lo que necesita la vista abierta. */
const PRELOAD_DELAY_MS = 2000;

/** Nombre de la vista abierta, que cada ruta declara en `handle`. */
function useViewTitle(): string {
  const handle: unknown = useMatches().at(-1)?.handle;
  if (typeof handle !== 'object' || handle === null || !('title' in handle)) return '';
  return typeof handle.title === 'string' ? handle.title : '';
}

/** Stream solo existe con el canal en vivo y en pantallas anchas: si deja de cumplirse, va a Chat. */
function useLeaveStream(pathname: string): void {
  const navigate = useNavigate();
  const screen = useScreen();
  const isOffline = useLive(state => state.historyLoaded && !state.stream.online);
  const isSmall = screen === 'phone' || screen === 'short';
  const mustLeave = pathname === PATHS.stream && (isOffline || isSmall);
  useEffect(() => {
    if (mustLeave) void navigate(PATHS.chat, { replace: true });
  }, [mustLeave, navigate]);
}

/** Con Comunidad a la vista, las novedades de seguidores ya se están viendo. */
function useSeeFollowers(isCommunity: boolean): void {
  const unread = useLive(state => state.followers.unread);
  useEffect(() => {
    if (isCommunity && unread > 0) dispatch({ type: 'followers/seen' });
  }, [isCommunity, unread]);
}

/** La primera vez no hay cuentas conectadas: en vez del chat, la app abre en Configuración. */
function useOpenSettingsFirst(pathname: string): void {
  const navigate = useNavigate();
  const botState = useLive(state => state.bot.state);
  const isStopped = botState === 'stopped';
  const { data } = useQuery({ ...accountsQuery(), enabled: isStopped });
  const isDecided = useRef(false);
  useEffect(() => {
    // Detenido no basta: también lo está mientras descansa. Iniciando, todavía no se sabe.
    const isKnown = botState !== 'unknown' && botState !== 'starting';
    if (isDecided.current || !isKnown || (isStopped && !data)) return;
    isDecided.current = true;
    const hasAccount = data?.accounts.some(account => account.user_id !== null) ?? false;
    if (isStopped && !hasAccount && pathname === PATHS.chat) void navigate(SETTINGS_PATHS.twitch);
  }, [botState, isStopped, data, pathname, navigate]);
}

/** Falta terminar la instalación: sus pasos van antes que la app. */
function useFinishInstalling(): void {
  const { data } = useQuery(sessionQuery());
  const isInstalling = data?.is_installing ?? false;
  useEffect(() => {
    if (isInstalling) leaveTo(ENTRY_PATHS.install);
  }, [isInstalling]);
}

/** Lo que se consultó mientras el bot no estaba falló o quedó viejo: se pide de nuevo. */
function useRefreshWhenBotStarts(): void {
  const queryClient = useQueryClient();
  const botState = useLive(state => state.bot.state);
  const lastState = useRef(botState);
  useEffect(() => {
    const previous = lastState.current;
    lastState.current = botState;
    if (botState === 'running' && previous !== 'running' && previous !== 'unknown') {
      void queryClient.invalidateQueries();
    }
  }, [botState, queryClient]);
}

/** Marco de la app: cabecera, vistas, avisos y la vista abierta. */
export function AppShell() {
  const { pathname, key } = useLocation();
  const title = useViewTitle();
  const isCommunity = pathname === PATHS.community;
  const [isEditingStream, setIsEditingStream] = useState(false);
  useLeaveStream(pathname);
  useSeeFollowers(isCommunity);
  useClipShortcut();
  useOpenSettingsFirst(pathname);
  useRefreshWhenBotStarts();
  useFinishInstalling();
  useEffect(() => {
    const timer = window.setTimeout(preloadViews, PRELOAD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useLayoutEffect(announceViewShown, [key]);
  useEffect(() => {
    document.title = title ? `${title} – bot-tv` : 'bot-tv';
  }, [title]);

  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      {/* `relative overflow-clip`: un texto solo para lectores de pantalla, al fondo de una vista, haría
          desplazarse la página entera. */}
      <div className="relative grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[var(--header-height)_var(--tabs-height)_minmax(0,1fr)] overflow-clip [grid-template-areas:'header''tabs''view'] phone:grid-rows-[var(--header-height)_minmax(0,1fr)_auto] phone:[grid-template-areas:'header''view''tabs'] short:grid-cols-[76px_minmax(0,1fr)] short:grid-rows-[var(--header-height)_minmax(0,1fr)] short:[grid-template-areas:'header_header''tabs_view']">
        <Header onEditStream={() => setIsEditingStream(true)} />
        <MainTabs />
        <main className="min-h-0 [grid-area:view]">
          <h1 className="sr-only">{title}</h1>
          <div id="vista" className="h-full [view-transition-name:vista]">
            <Suspense fallback={<LoadingState>Cargando...</LoadingState>}>
              <div key={viewOf(pathname)} className="h-full">
                <Outlet />
              </div>
            </Suspense>
          </div>
        </main>
      </div>
      <StreamEditor open={isEditingStream} onClose={() => setIsEditingStream(false)} />
      <Toaster hideFollowerNews={isCommunity} />
      <ExitGuard />
    </TooltipProvider>
  );
}
