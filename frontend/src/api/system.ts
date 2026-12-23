import { apiPost, ignoredSchema } from './client';

/** Cierra el proceso del bot y del servidor. */
export function exitBot(): Promise<unknown> {
  return apiPost('/api/exit', {}, ignoredSchema);
}
