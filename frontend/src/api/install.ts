import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';

import { apiGet, apiPost, ignoredSchema } from './client';

/** Los de antes de la cuenta los atiende el instalador; los demás, la app, con la sesión. */
const stepSchema = z.enum([
  'code',
  'database',
  'master_key',
  'owner',
  'save_key',
  'twitch',
  'mail',
  'channel',
  'done',
]);
export type InstallStep = z.infer<typeof stepSchema>;

const installSchema = z.object({
  step: stepSchema,
  /** Dónde está el código; null si no se abrió en el mismo equipo del servidor. */
  code_file: z.string().nullish(),
  has_code_file: z.boolean().optional(),
  redirect_uri: z.string().optional(),
  /** Aplicación de Twitch ya registrada, que venía de la versión anterior. */
  client_id: z.string().nullish(),
  email: z.string().optional(),
  channel: z.string().nullish(),
  has_mail: z.boolean().optional(),
});
export type InstallState = z.infer<typeof installSchema>;

export const INSTALL_KEY = ['install'];

export function installQuery() {
  return queryOptions({
    queryKey: INSTALL_KEY,
    queryFn: ({ signal }) => apiGet('/api/install', installSchema, signal),
  });
}

const nextSchema = z.object({ step: stepSchema });
type Next = z.infer<typeof nextSchema>;

export function sendInstallCode(code: string): Promise<Next> {
  return apiPost('/api/install/code', { code }, nextSchema);
}

export function saveDatabase(url: string): Promise<Next> {
  return apiPost('/api/install/database', { url }, nextSchema);
}

/** La base ya se usaba: con la clave de la copia se abre lo que guarda cifrado. */
export function openWithMasterKey(masterKey: string): Promise<Next> {
  return apiPost('/api/install/master-key', { master_key: masterKey }, nextSchema);
}

export function createOwner(data: { email: string; password: string }): Promise<Next> {
  return apiPost('/api/install/owner', data, nextSchema);
}

const MASTER_KEY_FILE = 'bot-tv-clave-maestra.txt';

/** Descarga la copia de la clave maestra. No pasa por ningún otro lugar de la página. */
export async function downloadMasterKey(): Promise<void> {
  const { text } = await withIdentity(() =>
    apiPost('/api/install/key-copy', {}, z.object({ text: z.string() }))
  );
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = MASTER_KEY_FILE;
  link.click();
  URL.revokeObjectURL(url);
}

export function saveTwitchApp(data: {
  client_id: string;
  client_secret: string;
}): Promise<unknown> {
  return withIdentity(() => apiPost('/api/install/twitch', data, ignoredSchema));
}

/** Envía una prueba con esa cuenta de Gmail, y la guarda si salió. */
export function tryMail(data: { address: string; password: string }): Promise<unknown> {
  return withIdentity(() => apiPost('/api/install/mail', data, ignoredSchema));
}

/** Da por hecho un paso. Decir cuál evita saltarse uno con dos clics seguidos. */
export function finishStep(from: InstallStep): Promise<Next> {
  return apiPost('/api/install/next', { from }, nextSchema);
}
