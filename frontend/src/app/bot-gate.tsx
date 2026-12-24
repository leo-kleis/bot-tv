import { CirclePause, CircleX } from 'lucide-react';
import { Outlet } from 'react-router';

import { ViewLink } from '@/components/view-link';
import { EmptyState, LoadingState } from '@/components/view-states';
import { SETTINGS_PATHS } from '@/lib/paths';
import { useLive } from '@/live';

/** Las vistas que necesitan el bot. Sin él dicen por qué y llevan a donde se resuelve. */
export function BotGate() {
  const { state, message } = useLive(live => live.bot);
  if (state === 'unknown' || state === 'running') return <Outlet />;
  if (state === 'starting') return <LoadingState>Iniciando el bot...</LoadingState>;
  return (
    <EmptyState icon={state === 'failed' ? CircleX : CirclePause} className="appear-1">
      {message ?? 'El bot no está en marcha.'}{' '}
      <ViewLink to={SETTINGS_PATHS.twitch}>Ir a Configuración</ViewLink>
    </EmptyState>
  );
}
