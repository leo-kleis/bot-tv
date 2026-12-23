import { useEffect } from 'react';
import { useRouteError } from 'react-router';

import { ErrorState } from '@/components/view-states';

/** Reemplaza solo la vista que falló: la cabecera y las demás pestañas siguen funcionando. */
export function ViewError() {
  const error = useRouteError();
  useEffect(() => console.error('Falló una vista', error), [error]);
  return (
    <div className="p-4">
      <ErrorState
        message="No se pudo mostrar esta vista. Recarga la app para intentarlo de nuevo."
        onRetry={() => window.location.reload()}
      />
    </div>
  );
}
