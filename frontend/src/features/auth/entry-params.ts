import { useState } from 'react';

import { DELETED_PARAM, EXPIRED_PARAM, leaveTo, RETURN_PARAM, safeReturnPath } from '@/lib/leave';
import {
  ADMIN_PATHS,
  ANALYTICS_PATHS,
  CHAT_PATHS,
  COMMUNITY_PATHS,
  PATHS,
  SETTINGS_PATHS,
} from '@/lib/paths';

const RESULT_PARAM = 'resultado';

const VIEW_NAMES: Record<string, string> = {
  [PATHS.chat]: 'Chat',
  [PATHS.stream]: 'Stream',
  [PATHS.analytics]: 'Analíticas',
  [PATHS.community]: 'Comunidad',
  [PATHS.agent]: 'Agente',
  [CHAT_PATHS.other]: 'Chat',
  [ANALYTICS_PATHS.other]: 'Analíticas',
  [COMMUNITY_PATHS.other]: 'Comunidad',
  ...Object.fromEntries(Object.values(SETTINGS_PATHS).map(path => [path, 'Configuración'])),
  ...Object.fromEntries(Object.values(ADMIN_PATHS).map(path => [path, 'Administración'])),
};

interface SignInParams {
  returnTo: string;
  /** Nombre de la vista a la que se vuelve; null si es el inicio. */
  returnName: string | null;
  isExpired: boolean;
  /** Se acaba de borrar la cuenta. "servidor" si era la de quien administra. */
  deleted: string | null;
  /** Cómo terminó la ida a Twitch, si se viene de ahí. */
  result: string | null;
}

/**
 * Por qué se llegó a la entrada. Se lee una vez y se quita de la dirección: recargar no debe
 * repetir un aviso viejo.
 */
export function useSignInParams(): SignInParams {
  const [params] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    const returnTo = safeReturnPath(query.get(RETURN_PARAM));
    const kept = returnTo === '/' ? '' : `?${RETURN_PARAM}=${returnTo}`;
    window.history.replaceState(window.history.state, '', window.location.pathname + kept);
    return {
      returnTo,
      returnName: VIEW_NAMES[returnTo] ?? null,
      isExpired: query.has(EXPIRED_PARAM),
      deleted: query.get(DELETED_PARAM),
      result: query.get(RESULT_PARAM),
    };
  });
  return params;
}

/** La clave de un enlace del correo. Va después del `#`, que el navegador no envía al servidor. */
export function useLinkKey(): string {
  const [key] = useState(() => window.location.hash.slice(1));
  return key;
}

/** Abre la app ya con la sesión. */
export function enterApp(path = '/'): void {
  leaveTo(path);
}
