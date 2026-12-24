import { CirclePause, CircleX } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router';

import { ViewLink } from '@/components/view-link';
import { EmptyState, LoadingState } from '@/components/view-states';
import { useOnlyBot } from '@/hooks/use-only-bot';
import { CHAT_PATHS, SETTINGS_PATHS } from '@/lib/paths';
import { useLive } from '@/live';

/** Las vistas que necesitan el bot. Sin él dicen por qué y llevan a donde se resuelve. */
export function BotGate() {
  const { state, message } = useLive(live => live.bot);
  const isInChat = useLocation().pathname === CHAT_PATHS.own;
  const isOnlyBot = useOnlyBot();

  if (state === 'unknown' || state === 'running') return <Outlet />;
  if (state === 'starting') return <LoadingState>Iniciando el bot...</LoadingState>;
  if (isInChat && isOnlyBot) return <Navigate to={CHAT_PATHS.other} replace />;
  return (
    <EmptyState icon={state === 'failed' ? CircleX : CirclePause} className="appear-1">
      {message ?? 'El bot no está en marcha.'}{' '}
      <ViewLink to={SETTINGS_PATHS.twitch}>Ir a Configuración</ViewLink>
      {isInChat && (
        <>
          {' '}
          <ViewLink to={CHAT_PATHS.other}>Abrir otro canal</ViewLink>
        </>
      )}
    </EmptyState>
  );
}
