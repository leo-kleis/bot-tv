import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { createQueryClient } from '@/api/query-client';
import { sessionQuery } from '@/api/session';
import { ConfirmIdentity } from '@/components/confirm-identity';
import { addExitEntry } from '@/features/shell';
import { endSession, reloadWhenRestored } from '@/lib/leave';
import { openLiveConnection } from '@/live';

import { routes } from './routes';

/** La app de quien ya entró. El servidor no entrega estas direcciones sin una sesión. */
export function start(root: HTMLElement): void {
  const queryClient = createQueryClient();

  async function checkSession(): Promise<void> {
    // Sin servidor no se sabe: se sigue intentando conectar.
    const session = await queryClient.fetchQuery(sessionQuery()).catch(() => null);
    if (session && !session.account) endSession();
  }

  addExitEntry();
  openLiveConnection({ onSessionEnded: endSession, onRejected: () => void checkSession() });
  // La página se vació al salir de la cuenta (`leaveTo`).
  reloadWhenRestored(() => !root.isConnected);
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={createBrowserRouter(routes)} />
        <ConfirmIdentity />
      </QueryClientProvider>
    </StrictMode>
  );
}
