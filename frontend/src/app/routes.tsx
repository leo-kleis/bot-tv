import { Navigate, type RouteObject } from 'react-router';

import { PATHS } from '@/lib/paths';

import { AppShell } from './app-shell';
import { NotFound } from './not-found';
import { ViewError } from './view-error';

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      {
        ErrorBoundary: ViewError,
        children: [
          { index: true, element: <Navigate to={PATHS.chat} replace /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];
