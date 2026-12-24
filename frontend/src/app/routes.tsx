import { Navigate, type RouteObject } from 'react-router';

import { PATHS } from '@/lib/paths';

import { AppShell } from './app-shell';
import { BotGate } from './bot-gate';
import { NotFound } from './not-found';
import { ViewError } from './view-error';
import { Admin, Agent, Analytics, Chat, Community, Settings, Stream } from './views';

/** Las rutas de la app. `handle.title` nombra la vista en la pestaña del navegador y en su título. */
export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      {
        ErrorBoundary: ViewError,
        children: [
          { index: true, element: <Navigate to={PATHS.chat} replace /> },
          {
            element: <BotGate />,
            children: [
              { path: PATHS.chat, element: <Chat />, handle: { title: 'Chat' } },
              { path: PATHS.stream, element: <Stream />, handle: { title: 'Stream' } },
              { path: PATHS.analytics, element: <Analytics />, handle: { title: 'Analíticas' } },
              { path: PATHS.community, element: <Community />, handle: { title: 'Comunidad' } },
              { path: PATHS.agent, element: <Agent />, handle: { title: 'Agente' } },
            ],
          },
          {
            path: `${PATHS.settings}/:section?`,
            element: <Settings />,
            handle: { title: 'Configuración' },
          },
          {
            path: `${PATHS.admin}/:section?`,
            element: <Admin />,
            handle: { title: 'Administración' },
          },
          { path: '*', element: <NotFound />, handle: { title: 'Página no encontrada' } },
        ],
      },
    ],
  },
];
