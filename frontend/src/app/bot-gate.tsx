import { CirclePause, CircleX } from 'lucide-react';
import { Link, Outlet } from 'react-router';

import { EmptyState, LoadingState } from '@/components/view-states';
import { PATHS } from '@/lib/paths';
import { useLive } from '@/live';

/** Las vistas que necesitan el bot. Sin él dicen por qué y llevan a donde se resuelve. */
export function BotGate() {
  const { state, message } = useLive(live => live.bot);
  if (state === 'unknown' || state === 'running') return <Outlet />;
  if (state === 'starting') return <LoadingState>Iniciando el bot...</LoadingState>;
  return (
    <EmptyState icon={state === 'failed' ? CircleX : CirclePause}>
      {message ?? 'El bot no está en marcha.'} <Link to={PATHS.settings}>Ir a Configuración</Link>
    </EmptyState>
  );
}
