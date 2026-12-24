import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';

import { apiGet, apiPost, ignoredSchema } from './client';

const mailSchema = z.object({
  /** Desde dónde salen los correos hoy. */
  address: z.string().nullable(),
  client_id: z.string().nullable(),
  redirect_uri: z.string(),
  /** Cuenta que ya dio permiso y todavía no envía, y por qué no salió su prueba. */
  waiting_address: z.string().nullable(),
  waiting_error: z.string().nullable(),
});
export type MailState = z.infer<typeof mailSchema>;

export const MAIL_KEY = ['server', 'mail'];

/** La cuenta que envía los correos de la app. Solo para quien administra. */
export function mailQuery() {
  return queryOptions({
    queryKey: MAIL_KEY,
    queryFn: ({ signal }) => apiGet('/api/server/mail', mailSchema, signal),
  });
}

/** Página de Google donde se da el permiso. Nada cambia hasta que la cuenta nueva envíe. */
export function changeMail(app?: {
  client_id: string;
  client_secret: string;
}): Promise<{ url: string }> {
  return withIdentity(() => apiPost('/api/server/mail', { ...app }, z.object({ url: z.string() })));
}

/** Envía una prueba: con la cuenta nueva, si hay una esperando, o con la de siempre. */
export function tryMail(): Promise<unknown> {
  return withIdentity(() => apiPost('/api/server/mail/test', {}, ignoredSchema));
}

export function discardMail(): Promise<unknown> {
  return apiPost('/api/server/mail/discard', {}, ignoredSchema);
}
