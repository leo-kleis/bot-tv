import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import type { AccountRole } from '@/api/accounts';

export const ROLE_LABELS: Record<AccountRole, string> = { bot: 'Bot', broadcaster: 'Streamer' };

const OTHER_ROLE: Record<AccountRole, AccountRole> = { bot: 'broadcaster', broadcaster: 'bot' };

/** Cómo vuelve la persona desde Twitch: los códigos los pone el servidor en la dirección. */
const FAILURES: Record<string, (role: AccountRole | null) => string> = {
  cancelled: () => 'Cancelaste el inicio de sesión en Twitch. La cuenta no cambió.',
  expired: () => 'El intento venció. Conecta la cuenta otra vez.',
  invalid: () => 'La respuesta de Twitch no era de este intento. Conecta la cuenta otra vez.',
  missing_scopes: () =>
    'Twitch no entregó todos los permisos que la app necesita. Conecta la cuenta otra vez y acéptalos.',
  same_account: role =>
    role
      ? `Entraste con la misma cuenta que usas como ${ROLE_LABELS[OTHER_ROLE[role]]}. Conecta una distinta.`
      : 'Entraste con una cuenta que ya está conectada. Conecta una distinta.',
  taken: () => 'Esa cuenta de Twitch ya está en otra cuenta de bot-tv.',
  not_linked: () =>
    'Entraste a Twitch con una cuenta que no está vinculada. Confirma con la tuya, o de otra forma.',
  failed: () => 'Twitch no completó el inicio de sesión. Inténtalo de nuevo en unos minutos.',
};

export interface LoginResult {
  /** La sección a la que se volvió. */
  path: string;
  /** null si no se supo de qué cuenta era el intento. */
  role: AccountRole | null;
  /** Qué pasó; null si salió bien. */
  failure: string | null;
  /** Se fue a Twitch solo para demostrar quién es. */
  isConfirmed: boolean;
}

function parseResult(path: string, params: URLSearchParams): LoginResult | null {
  const result = params.get('resultado');
  if (!result) return null;
  const account = params.get('cuenta');
  const role = account === 'bot' || account === 'broadcaster' ? account : null;
  if (result === 'connected') return { path, role, failure: null, isConfirmed: false };
  if (result === 'confirmed') return { path, role: null, failure: null, isConfirmed: true };
  // Lo que venga en la dirección lo puede escribir cualquiera.
  const describe = FAILURES[Object.hasOwn(FAILURES, result) ? result : 'failed'];
  return { path, role, failure: describe?.(role) ?? null, isConfirmed: false };
}

/** Resultado del inicio de sesión del que se vuelve, si se viene de uno. */
export function useLoginResult(): LoginResult | null {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  // Se lee una vez: la dirección se limpia para que recargar no lo repita.
  const [result] = useState(() => parseResult(pathname, params));
  return result;
}
