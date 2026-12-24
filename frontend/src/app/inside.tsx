import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { createQueryClient } from '@/api/query-client';
import { sessionQuery } from '@/api/session';
import { ConfirmIdentity } from '@/components/confirm-identity';
import { addExitEntry } from '@/features/shell';
import { endSession, mountApp, reloadWhenRestored } from '@/lib/leave';
import { reloadForUpdate } from '@/lib/update';
import { notify, openLiveConnection } from '@/live';

import { syncReading } from './reading-sync';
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
  void syncReading(queryClient);
  openLiveConnection({
    onSessionEnded: endSession,
    onRejected: () => void checkSession(),
    onOutdated: () =>
      reloadForUpdate(queryClient, () =>
        notify.success('Hay una versión nueva. Se abrirá cuando termines lo que estás haciendo.')
      ),
  });
  // La página se vació al salir de la cuenta (`leaveTo`).
  reloadWhenRestored(() => !root.isConnected);
  mountApp(
    root,
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={createBrowserRouter(routes)} />
        <ConfirmIdentity />
      </QueryClientProvider>
    </StrictMode>
  );
}
