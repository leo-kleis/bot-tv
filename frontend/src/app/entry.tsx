import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { createQueryClient } from '@/api/query-client';
import { ConfirmIdentity } from '@/components/confirm-identity';
import {
  CloseDevicePage,
  EntryLayout,
  PrivacyPage,
  RecoverPage,
  RegisterPage,
  SignInPage,
  VerifyEmailPage,
} from '@/features/auth';
import { InstallPage } from '@/features/install';
import { reloadWhenRestored } from '@/lib/leave';
import { ENTRY_PATHS } from '@/lib/paths';

import { ViewError } from './view-error';

const routes: RouteObject[] = [
  { path: ENTRY_PATHS.install, element: <InstallPage />, ErrorBoundary: ViewError },
  {
    element: <EntryLayout />,
    ErrorBoundary: ViewError,
    children: [
      { path: ENTRY_PATHS.signIn, element: <SignInPage /> },
      { path: ENTRY_PATHS.register, element: <RegisterPage /> },
      { path: ENTRY_PATHS.verify, element: <VerifyEmailPage /> },
      { path: ENTRY_PATHS.recover, element: <RecoverPage /> },
      { path: ENTRY_PATHS.closeDevice, element: <CloseDevicePage /> },
      { path: ENTRY_PATHS.privacy, element: <PrivacyPage /> },
      { path: '*', element: <Navigate to={ENTRY_PATHS.signIn} replace /> },
    ],
  },
];

/** Las pantallas de quien todavía no entra. No abren la conexión en vivo ni cargan ninguna vista. */
export function start(root: HTMLElement): void {
  // Al volver desde Twitch con el botón atrás, el botón seguiría diciendo "Abriendo Twitch...".
  reloadWhenRestored(() => true);
  // Un enlace del correo pegado en esta misma pestaña solo cambia lo que va después del `#`.
  window.addEventListener('hashchange', () => window.location.reload());
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={createBrowserRouter(routes)} />
        <ConfirmIdentity />
      </QueryClientProvider>
    </StrictMode>
  );
}
