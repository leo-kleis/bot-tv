import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';

import { apiGet, apiPost, ignoredSchema, listOf } from './client';

function isChallenge(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'challenge' in value;
}

const creationSchema = z.object({
  // Lo arma el servidor con la biblioteca del estándar y lo lee la del navegador.
  options: z.custom<PublicKeyCredentialCreationOptionsJSON>(isChallenge),
  attempt: z.string(),
});
const requestSchema = z.object({
  options: z.custom<PublicKeyCredentialRequestOptionsJSON>(isChallenge),
  attempt: z.string(),
});

const passkeySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Dirección donde se creó: solo sirve ahí. */
  site: z.string(),
  created_at: z.string(),
  last_used_at: z.string().nullable(),
});
export type Passkey = z.infer<typeof passkeySchema>;

export const PASSKEYS_KEY = ['me', 'passkeys'];

export function passkeysQuery() {
  return queryOptions({
    queryKey: PASSKEYS_KEY,
    queryFn: ({ signal }) =>
      apiGet('/api/me/passkeys', listOf(passkeySchema, 'las llaves de acceso'), signal),
  });
}

/** Crea una llave en este equipo y la guarda en la cuenta. */
export async function addPasskey(): Promise<void> {
  const { options, attempt } = await withIdentity(() =>
    apiPost('/api/me/passkeys/start', {}, creationSchema)
  );
  const credential = await startRegistration({ optionsJSON: options });
  await apiPost('/api/me/passkeys', { attempt, credential }, ignoredSchema);
}

export function removePasskey(id: string): Promise<unknown> {
  return withIdentity(() => apiPost('/api/me/passkeys/remove', { id }, ignoredSchema));
}

export interface PasskeyAnswer {
  attempt: string;
  credential: AuthenticationResponseJSON;
}

/** Pide una llave al equipo. Sirve para entrar y para confirmar quién es. */
export async function answerWithPasskey(): Promise<PasskeyAnswer> {
  const { options, attempt } = await apiPost('/api/session/passkey/start', {}, requestSchema);
  return { attempt, credential: await startAuthentication({ optionsJSON: options }) };
}
