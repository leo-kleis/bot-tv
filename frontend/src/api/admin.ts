import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';

import { apiDownload, apiGet, apiPost, ignoredSchema, listOf, withQuery } from './client';

// ── Actividad ──

const checkSchema = z
  .object({
    at: z.string(),
    checked: z.number(),
    problem: z.string().nullable(),
    /** Registro donde se notó. */
    row_id: z.number().nullable(),
  })
  .nullable();
export type AuditCheck = z.infer<typeof checkSchema>;

const activityRowSchema = z.object({
  id: z.number(),
  at: z.string(),
  account_number: z.number().nullable(),
  who: z.string(),
  category_label: z.string(),
  label: z.string(),
  target: z.string().nullable(),
  outcome: z.enum(['started', 'done', 'refused', 'failed']),
  reason: z.string().nullable(),
  /** Qué es cada dato, y cuánto vale. */
  detail: z.array(z.tuple([z.string(), z.string()])),
  address: z.string().nullable(),
  device: z.string().nullable(),
  session_id: z.string().nullable(),
});
export type ActivityRow = z.infer<typeof activityRowSchema>;

const activityPageSchema = z.object({
  rows: listOf(activityRowSchema, 'la actividad'),
  has_more: z.boolean(),
  /** null si se buscó un texto: contarlas exigiría abrirlas todas. */
  total: z.number().nullable(),
  groups: z.array(z.object({ id: z.string(), name: z.string() })),
  check: checkSchema,
});

export interface ActivityFilter {
  text: string;
  /** Número de la cuenta; "0" es sin cuenta. */
  account: string;
  group: string;
  outcome: string;
}

export const ACTIVITY_KEY = ['admin', 'activity'];

export function activityQuery(filter: ActivityFilter) {
  return infiniteQueryOptions({
    queryKey: [...ACTIVITY_KEY, filter],
    queryFn: ({ pageParam, signal }) =>
      apiGet(
        withQuery('/api/admin/activity', { ...filter, before: pageParam }),
        activityPageSchema,
        signal
      ),
    initialPageParam: null as number | null,
    getNextPageParam: page => (page.has_more ? (page.rows.at(-1)?.id ?? null) : null),
  });
}

export function verifyAudit(): Promise<AuditCheck> {
  return apiPost('/api/admin/activity/verify', {}, checkSchema);
}

/** Lo que muestran los filtros, para una planilla. */
export function exportActivity(filter: ActivityFilter): Promise<Blob> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return withIdentity(() => apiDownload('/api/admin/activity/export', { ...filter, zone }));
}

// ── Cuentas ──

const accountSchema = z.object({
  number: z.number(),
  name: z.string(),
  email: z.string(),
  is_owner: z.boolean(),
  is_active: z.boolean(),
  is_email_verified: z.boolean(),
  is_online: z.boolean(),
  channel: z.string().nullable(),
  twitch_id: z.string().nullable(),
  last_seen_at: z.string().nullable(),
  today: z.object({ actions: z.number(), errors: z.number(), questions: z.number() }),
});
export type AdminAccount = z.infer<typeof accountSchema>;

const accountDetailSchema = accountSchema.extend({
  sessions: z.array(
    z.object({
      id: z.string(),
      device: z.string(),
      address: z.string(),
      method: z.enum(['password', 'twitch', 'passkey', 'link', 'install']),
      created_at: z.string(),
      is_current: z.boolean(),
    })
  ),
});

export const ACCOUNTS_KEY = ['admin', 'accounts'];

export function accountsQuery() {
  return queryOptions({
    queryKey: ACCOUNTS_KEY,
    queryFn: ({ signal }) =>
      apiGet('/api/admin/accounts', listOf(accountSchema, 'las cuentas'), signal),
  });
}

export function accountQuery(number: number) {
  return queryOptions({
    queryKey: [...ACCOUNTS_KEY, number],
    queryFn: ({ signal }) => apiGet(`/api/admin/accounts/${number}`, accountDetailSchema, signal),
  });
}

/** Cierra una sesión de la cuenta. Sin decir cuál, todas. */
export function closeSessions(data: { number: number; session?: string }): Promise<unknown> {
  const body = data.session ? { session: data.session } : {};
  return withIdentity(() =>
    apiPost(`/api/admin/accounts/${data.number}/close`, body, ignoredSchema)
  );
}

export function setAccountActive(data: { number: number; isActive: boolean }): Promise<unknown> {
  const action = data.isActive ? 'restore' : 'suspend';
  return withIdentity(() =>
    apiPost(`/api/admin/accounts/${data.number}/${action}`, {}, ignoredSchema)
  );
}

const inviteSchema = z.object({ url: z.string(), email: z.string() });

export function invite(email: string): Promise<z.infer<typeof inviteSchema>> {
  return withIdentity(() => apiPost('/api/admin/accounts/invite', { email }, inviteSchema));
}

// ── Alertas ──

const alertsSchema = z.object({
  pending: z.array(
    z.object({
      id: z.number(),
      at: z.string(),
      kind: z.string(),
      title: z.string(),
      text: z.string(),
      /** null si no es de una cuenta, o si ya no existe. */
      account_number: z.number().nullable(),
    })
  ),
  email: z.string(),
});

export const ALERTS_KEY = ['admin', 'alerts'];

export function alertsQuery() {
  return queryOptions({
    queryKey: ALERTS_KEY,
    queryFn: ({ signal }) => apiGet('/api/admin/alerts', alertsSchema, signal),
  });
}

export function reviewAlert(id: number): Promise<unknown> {
  return apiPost(`/api/admin/alerts/${id}/review`, {}, ignoredSchema);
}

// ── Registros ──

const logSchema = z.object({
  id: z.number(),
  at: z.string(),
  level: z.string(),
  module: z.string(),
  text: z.string(),
});
export type LogLine = z.infer<typeof logSchema>;

const logsSchema = z.object({
  /** Del más nuevo al más antiguo. */
  entries: z.array(logSchema),
  has_more: z.boolean(),
  days: z.number(),
});

/** Los que llegaron después de uno, o los anteriores a otro. */
export function readLogs(
  params: { level: string; text: string; after?: number; before?: number },
  signal?: AbortSignal
): Promise<z.infer<typeof logsSchema>> {
  return apiGet(withQuery('/api/admin/logs', params), logsSchema, signal);
}

// ── Servidor ──

const serverSchema = z.object({
  twitch_id_end: z.string().nullable(),
  mail: z.object({ address: z.string().nullable(), sent_today: z.number(), limit: z.number() }),
  public_url: z.string().nullable(),
  /** Con qué dirección se está usando ahora. */
  here: z.string(),
  /** Lo que hay que registrar en Twitch y en Google con esa dirección. */
  redirect_uris: z.array(z.string()),
  database: z.object({ operations: z.number(), limit: z.number().nullable() }),
  audit_days: z.number(),
  log_days: z.number(),
  contact: z.string().nullable(),
  key_copied_at: z.string().nullable(),
  /** Cuentas con la app abierta. */
  online: z.number(),
});
export type ServerState = z.infer<typeof serverSchema>;

export const SERVER_KEY = ['admin', 'server'];

export function serverQuery() {
  return queryOptions({
    queryKey: SERVER_KEY,
    queryFn: ({ signal }) => apiGet('/api/admin/server', serverSchema, signal),
  });
}

export function changeTwitchApp(data: {
  client_id: string;
  client_secret: string;
}): Promise<{ needs_linking: boolean }> {
  return withIdentity(() =>
    apiPost('/api/admin/server/twitch', data, z.object({ needs_linking: z.boolean() }))
  );
}

export function setPublicAddress(): Promise<unknown> {
  return withIdentity(() => apiPost('/api/admin/server/address', {}, ignoredSchema));
}

export function changeRetention(data: { audit_days: number; log_days: number }): Promise<unknown> {
  return withIdentity(() => apiPost('/api/admin/server/retention', data, ignoredSchema));
}

export function changeContact(contact: string): Promise<unknown> {
  return withIdentity(() => apiPost('/api/admin/server/contact', { contact }, ignoredSchema));
}

/** El texto del archivo con la clave maestra. */
export async function copyMasterKey(): Promise<string> {
  const { text } = await withIdentity(() =>
    apiPost('/api/admin/server/key-copy', {}, z.object({ text: z.string() }))
  );
  return text;
}
