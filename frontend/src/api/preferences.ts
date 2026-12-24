import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';

import { apiGet, apiPost, ignoredSchema } from './client';

const preferencesSchema = z.object({
  /** null si la cuenta nunca lo cambió. */
  text_size: z.number().nullable(),
  hide_bots: z.boolean(),
  /** Desde cuándo está la clave; la clave no se vuelve a mostrar. */
  gemini_key_saved_at: z.string().nullable(),
});

export const PREFERENCES_KEY = ['preferences'];

/** Lo que sigue a la cuenta a cualquier navegador. */
export function preferencesQuery() {
  return queryOptions({
    queryKey: PREFERENCES_KEY,
    queryFn: ({ signal }) => apiGet('/api/preferences', preferencesSchema, signal),
  });
}

export function savePreferences(data: { text_size: number; hide_bots: boolean }): Promise<unknown> {
  return apiPost('/api/preferences', data, ignoredSchema);
}

/** El servidor le pregunta antes a Google si sirve. */
export function saveGeminiKey(key: string): Promise<unknown> {
  return withIdentity(() => apiPost('/api/preferences/gemini', { key }, ignoredSchema));
}

export function removeGeminiKey(): Promise<unknown> {
  return withIdentity(() => apiPost('/api/preferences/gemini/remove', {}, ignoredSchema));
}
