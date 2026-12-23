import { useLocation, useNavigate } from 'react-router';

import { ConfirmDialog } from '@/components/confirm-dialog';

import { isExitEntry } from './exit-entry';

/** Al retroceder más allá de la primera vista, pregunta antes de salir de la app. */
export function ExitGuard() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <ConfirmDialog
      open={isExitEntry(location.state)}
      title="¿Deseas salir de la aplicación?"
      description="Estás en la pantalla principal. Presiona nuevamente el botón atrás para salir."
      tone="warning"
      cancelLabel="Permanecer en la app"
      closeOnBack={false}
      onCancel={() => void navigate(1)}
    />
  );
}
