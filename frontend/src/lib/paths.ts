/** Dirección de cada vista. El servidor entrega la app en cualquiera de ellas. */
export const PATHS = {
  chat: '/chat',
  stream: '/stream',
  analytics: '/analiticas',
  community: '/comunidad',
  agent: '/agente',
  settings: '/configuracion',
  /** Solo la ve quien administra el servidor. */
  admin: '/administracion',
} as const;

/** El chat del canal propio, y el de otro. */
export const CHAT_PATHS = { own: PATHS.chat, other: `${PATHS.chat}/otro` } as const;

/** La comunidad y las analíticas del canal propio, y las del otro que está abierto. */
export const COMMUNITY_PATHS = {
  own: PATHS.community,
  other: `${PATHS.community}/otro`,
} as const;
export const ANALYTICS_PATHS = {
  own: PATHS.analytics,
  other: `${PATHS.analytics}/otro`,
} as const;

/** Secciones de Configuración. La primera es la que se abre. */
export const SETTINGS_PATHS = {
  account: PATHS.settings,
  security: `${PATHS.settings}/seguridad`,
  twitch: `${PATHS.settings}/twitch`,
  agent: `${PATHS.settings}/agente`,
  preferences: `${PATHS.settings}/preferencias`,
  data: `${PATHS.settings}/datos`,
} as const;

/** Secciones de Administración. Los correos de las alertas llevan a ellas (notices.py). */
export const ADMIN_PATHS = {
  activity: PATHS.admin,
  accounts: `${PATHS.admin}/cuentas`,
  logs: `${PATHS.admin}/registros`,
  alerts: `${PATHS.admin}/alertas`,
  /** Google vuelve aquí al cambiar la cuenta que envía los correos (web/api/mail.py). */
  server: `${PATHS.admin}/servidor`,
} as const;

/** La vista a la que pertenece una dirección: la de una sección es la de su vista. */
export function viewOf(pathname: string): string {
  return `/${pathname.split('/')[1] ?? ''}`;
}

/** Pantallas que se ven sin haber entrado. La lista que manda es la del servidor (gate.py). */
export const ENTRY_PATHS = {
  signIn: '/entrar',
  register: '/registro',
  verify: '/confirmar',
  recover: '/recuperar',
  closeDevice: '/cerrar',
  privacy: '/privacidad',
  /** Existe solo hasta terminar la instalación. Desde la cuenta en adelante pide sesión. */
  install: '/instalar',
} as const;

export function isEntryPath(pathname: string): boolean {
  const paths: readonly string[] = Object.values(ENTRY_PATHS);
  return paths.includes(pathname);
}
