import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

/** Otro nombre que el de la ida a Twitch: a Servidor se vuelve de los dos. */
const RESULT_PARAM = 'google';
export const CONNECTED = 'connected';
export const WRONG_APP = 'wrong_app';
/** Cómo se vuelve de Google sin el permiso: los códigos los pone el servidor en la dirección. */
const FAILURES: Record<string, string> = {
  cancelled: 'Cancelaste el permiso en Google. No cambió nada.',
  expired: 'El intento venció. Conecta la cuenta otra vez.',
  invalid: 'La respuesta de Google no era de este intento. Conecta la cuenta otra vez.',
  missing_scopes: 'Faltó aceptar el permiso para enviar correos. Conecta la cuenta y márcalo.',
  [WRONG_APP]: 'Google no reconoce esas claves. Cópialas de nuevo de tu proyecto.',
  failed: 'Google no completó la conexión. Inténtalo de nuevo en unos minutos.',
};

/** Qué pasó en Google; null si salió bien o no se viene de ahí. */
export function describeGoogleFailure(result: string | null): string | null {
  if (!result || result === CONNECTED) return null;
  // Lo que venga en la dirección lo puede escribir cualquiera.
  return FAILURES[Object.hasOwn(FAILURES, result) ? result : 'failed'] ?? null;
}

/** Cómo se volvió de Google, si se viene de ahí. */
export function useGoogleResult(): string | null {
  const [params, setParams] = useSearchParams();
  // Se lee una vez y se quita de la dirección: recargar no debe repetirlo.
  const [result] = useState(() => params.get(RESULT_PARAM));
  useEffect(() => {
    if (params.has(RESULT_PARAM)) setParams({}, { replace: true });
  }, [params, setParams]);
  return result;
}
