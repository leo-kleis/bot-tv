import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { expectSessionEnd } from '@/lib/leave';

import { apiGet, apiPost, ignoredSchema } from './client';
import type { PasskeyAnswer } from './passkeys';

/** Cuenta de la app, que no es la de Twitch. */
const accountSchema = z.object({
  email: z.string(),
  name: z.string(),
  is_owner: z.boolean(),
  is_email_verified: z.boolean(),
});

const sessionSchema = z.object({
  /** null si nadie ha entrado en este navegador. */
  account: accountSchema.nullable(),
  /** Usuario de Twitch cuya foto representa a la cuenta. */
  twitch_id: z.string().nullable(),
  /** Quien administra todavía no termina la instalación. */
  is_installing: z.boolean(),
  can_use_twitch: z.boolean(),
  /** Las llaves solo valen en la dirección pública de la app y en localhost. */
  can_use_passkey: z.boolean(),
  /** El servidor tiene un correo desde el que enviar el enlace. */
  can_recover: z.boolean(),
});

export function sessionQuery() {
  return queryOptions({
    queryKey: ['session'],
    queryFn: ({ signal }) => apiGet('/api/session', sessionSchema, signal),
  });
}

/** Lo que el aviso de privacidad dice de este servidor. */
const privacySchema = z.object({
  /** Dónde se piden los datos propios, si quien administra lo definió. */
  contact: z.string().nullable(),
  /** Cuánto se guarda la auditoría. */
  audit_days: z.number(),
  log_days: z.number(),
});

export function privacyQuery() {
  return queryOptions({
    queryKey: ['privacy'],
    queryFn: ({ signal }) => apiGet('/api/privacy', privacySchema, signal),
    staleTime: Infinity,
  });
}

const signedInSchema = z.object({
  account: accountSchema.nullable(),
  /** Falta el código que se envió al correo: esto lo acompaña. */
  code_key: z.string().optional(),
});
export type SignedIn = z.infer<typeof signedInSchema>;

export function signIn(data: { identifier: string; password: string }): Promise<SignedIn> {
  return apiPost('/api/session/password', data, signedInSchema);
}

export function signInWithCode(data: { key: string; code: string }): Promise<SignedIn> {
  return apiPost('/api/session/code', data, signedInSchema);
}

const urlSchema = z.object({ url: z.string() });

/** Entrega la página de Twitch a la que hay que ir para entrar. */
export function startTwitchSignIn(data: {
  volver: string;
  /** Que Twitch pregunte con qué cuenta, aunque ya haya una abierta. */
  asks_account: boolean;
}): Promise<{ url: string }> {
  return apiPost('/api/session/twitch', data, urlSchema);
}

export function signInWithPasskey(data: PasskeyAnswer): Promise<SignedIn> {
  return apiPost('/api/session/passkey', { ...data }, signedInSchema);
}

export async function signOut(): Promise<unknown> {
  // La conexión en vivo se corta antes de la respuesta, y no es que la sesión haya vencido.
  expectSessionEnd(true);
  try {
    return await apiPost('/api/session/close', {}, ignoredSchema);
  } catch (error) {
    expectSessionEnd(false);
    throw error;
  }
}

/** Demuestra de nuevo quién es, para un cambio delicado. */
export function confirmIdentity(proof: { password: string } | PasskeyAnswer): Promise<unknown> {
  return apiPost('/api/session/confirm', { ...proof }, ignoredSchema);
}

/** Entrega la página de Twitch por la que hay que volver a pasar. */
export function confirmWithTwitch(volver: string): Promise<{ url: string }> {
  return apiPost('/api/session/confirm/twitch', { volver }, urlSchema);
}

export function requestRecovery(identifier: string): Promise<unknown> {
  return apiPost('/api/session/recover', { identifier }, ignoredSchema);
}

export function resetPassword(data: { key: string; password: string }): Promise<unknown> {
  return apiPost('/api/session/reset', data, ignoredSchema);
}

const invitationSchema = z.object({
  /** Quién invita. */
  from: z.string(),
  expires_at: z.string(),
  /** Si la invitación es para un correo, solo sirve con ese. */
  email: z.string().nullable(),
});

export function invitationQuery(key: string) {
  return queryOptions({
    queryKey: ['invitation', key],
    queryFn: () => apiPost('/api/session/invitation', { key }, invitationSchema),
    staleTime: Infinity,
  });
}

export function register(data: {
  key: string;
  email: string;
  password: string;
  accepts_privacy: boolean;
}): Promise<unknown> {
  return apiPost('/api/session/register', data, ignoredSchema);
}

export function verifyEmail(key: string): Promise<SignedIn> {
  return apiPost('/api/session/verify', { key }, signedInSchema);
}

/** "No fui yo": saca al equipo del que avisó un correo. */
export function closeUnknownDevice(key: string): Promise<unknown> {
  return apiPost('/api/session/close-device', { key }, ignoredSchema);
}
