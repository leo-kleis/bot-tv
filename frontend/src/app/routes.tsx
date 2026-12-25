import { Navigate, type RouteObject } from 'react-router';

import { ANALYTICS_PATHS, CHAT_PATHS, COMMUNITY_PATHS, PATHS } from '@/lib/paths';

import { AppShell } from './app-shell';
import { BotGate } from './bot-gate';
import { NotFound } from './not-found';
import { ViewError } from './view-error';
import {
  Admin,
  Agent,
  Analytics,
  Chat,
  Community,
  OtherAnalytics,
  OtherChat,
  OtherCommunity,
  Settings,
  Stream,
} from './views';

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
              { path: CHAT_PATHS.own, element: <Chat />, handle: { title: 'Chat' } },
              { path: PATHS.stream, element: <Stream />, handle: { title: 'Stream' } },
              { path: PATHS.analytics, element: <Analytics />, handle: { title: 'Analíticas' } },
              { path: PATHS.community, element: <Community />, handle: { title: 'Comunidad' } },
              {
                path: ANALYTICS_PATHS.other,
                element: <OtherAnalytics />,
                handle: { title: 'Analíticas de otro canal' },
              },
              {
                path: COMMUNITY_PATHS.other,
                element: <OtherCommunity />,
                handle: { title: 'Comunidad de otro canal' },
              },
              { path: PATHS.agent, element: <Agent />, handle: { title: 'Agente' } },
            ],
          },
          // Funciona sin un canal propio, y con el bot detenido.
          { path: CHAT_PATHS.other, element: <OtherChat />, handle: { title: 'Otro canal' } },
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
