import { lazy } from 'react';

// Cada vista viene en su propio archivo. Stream va con el marco: comparte su ventana de edición, que
// se abre desde la cabecera.
export { View as Stream } from '@/features/stream';

const chat = () => import('@/features/chat');
const analytics = () => import('@/features/analytics');
const community = () => import('@/features/community');
const settings = () => import('@/features/settings');
const agent = () => import('@/features/agent');
const admin = () => import('@/features/admin');

export const Chat = lazy(async () => ({ default: (await chat()).View }));
export const OtherChat = lazy(async () => ({ default: (await chat()).OtherView }));
export const Analytics = lazy(async () => ({ default: (await analytics()).View }));
export const OtherAnalytics = lazy(async () => ({ default: (await analytics()).OtherView }));
export const Community = lazy(async () => ({ default: (await community()).View }));
export const OtherCommunity = lazy(async () => ({ default: (await community()).OtherView }));
export const Settings = lazy(async () => ({ default: (await settings()).View }));
export const Agent = lazy(async () => ({ default: (await agent()).View }));
// No se descarga de antemano: casi nadie la ve.
export const Admin = lazy(async () => ({ default: (await admin()).View }));

/** Descarga las demás vistas con la app ya abierta, para que cambiar entre ellas no espere a la red. */
export function preloadViews(): void {
  for (const load of [chat, community, agent, settings, analytics]) {
    // Si falla no pasa nada: se vuelve a pedir al abrir la vista.
    load().catch(() => undefined);
  }
}
