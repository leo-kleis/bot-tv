import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';
import { botStateSchema } from '@/live';

import { apiGet, apiPost, ignoredSchema } from './client';

const roleSchema = z.enum(['bot', 'broadcaster']);
/** Para qué se usa una cuenta de Twitch. Hay a lo más una por rol. */
export type AccountRole = z.infer<typeof roleSchema>;

const accountSchema = z.object({
  role: roleSchema,
  /** null mientras no hay una cuenta conectada en este rol. */
  user_id: z.string().nullable(),
  username: z.string().nullable(),
  connected_at: z.string().nullable(),
  /** Permisos que la app necesita y la cuenta no dio. */
  missing_scopes: z.array(z.string()),
  /** Twitch dejó de aceptar su sesión. */
  is_expired: z.boolean(),
});
export type TwitchAccount = z.infer<typeof accountSchema>;

const accountsSchema = z.object({
  accounts: z.array(accountSchema),
  /** El mismo estado que llega en vivo, para cuando no hay WebSocket. */
  bot: z.object({ state: botStateSchema, message: z.string().nullable() }),
  /** Dirección que se registra en la consola de Twitch. */
  redirect_uri: z.string(),
  /** Por qué este servidor no deja cambiar las cuentas; null si deja. */
  blocked_reason: z.string().nullable(),
});

export const ACCOUNTS_KEY = ['accounts'];

export function accountsQuery() {
  return queryOptions({
    queryKey: ACCOUNTS_KEY,
    queryFn: ({ signal }) => apiGet('/api/accounts', accountsSchema, signal),
  });
}

/** Prepara el inicio de sesión y entrega la página de Twitch a la que hay que ir. */
export function startConnection(role: AccountRole): Promise<{ url: string }> {
  return withIdentity(() =>
    apiPost(`/api/accounts/${role}/connect`, {}, z.object({ url: z.string() }))
  );
}

export function disconnectAccount(role: AccountRole): Promise<unknown> {
  return withIdentity(() => apiPost(`/api/accounts/${role}/disconnect`, {}, ignoredSchema));
}

/** Inicia el bot, o lo reintenta ya si esperaba para hacerlo. Su estado llega por el WebSocket. */
export function startBot(): Promise<unknown> {
  return apiPost('/api/bot/start', {}, ignoredSchema);
}
