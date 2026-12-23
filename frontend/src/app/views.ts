import { lazy } from 'react';

// Cada vista se descarga la primera vez que se abre. Stream va con el marco: comparte su ventana de
// edición, que se abre desde la cabecera.
export { View as Stream } from '@/features/stream';

export const Chat = lazy(async () => ({ default: (await import('@/features/chat')).View }));
export const Analytics = lazy(async () => ({
  default: (await import('@/features/analytics')).View,
}));
export const Community = lazy(async () => ({
  default: (await import('@/features/community')).View,
}));
export const Settings = lazy(async () => ({ default: (await import('@/features/settings')).View }));
export const Agent = lazy(async () => ({ default: (await import('@/features/agent')).View }));
