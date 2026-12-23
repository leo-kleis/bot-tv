import { useState } from 'react';
import { useSearchParams } from 'react-router';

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
  failed: () => 'Twitch no completó el inicio de sesión. Inténtalo de nuevo en unos minutos.',
};

export interface LoginResult {
  /** null si no se supo de qué cuenta era el intento. */
  role: AccountRole | null;
  /** Qué pasó; null si la cuenta quedó conectada. */
  failure: string | null;
}

function parseResult(params: URLSearchParams): LoginResult | null {
  const result = params.get('resultado');
  if (!result) return null;
  const account = params.get('cuenta');
  const role = account === 'bot' || account === 'broadcaster' ? account : null;
  if (result === 'connected') return { role, failure: null };
  const describe = FAILURES[result] ?? FAILURES.failed;
  return { role, failure: describe?.(role) ?? null };
}

/** Resultado del inicio de sesión del que se vuelve, si se viene de uno. */
export function useLoginResult(): LoginResult | null {
  const [params] = useSearchParams();
  // Se lee una vez: la dirección se limpia para que recargar no lo repita.
  const [result] = useState(() => parseResult(params));
  return result;
}
