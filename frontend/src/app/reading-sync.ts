import type { QueryClient } from '@tanstack/react-query';

import { preferencesQuery, savePreferences } from '@/api/preferences';
import {
  applyReading,
  NOTHING_CHOSEN,
  getEarlierReading,
  type Reading,
  watchReading,
} from '@/lib/storage';
import { notify } from '@/live';

/** Mover el control pasa por muchos valores: se guarda cuando se detiene. */
const SAVE_DELAY_MS = 700;

/** El tamaño del texto y "ocultar bots" siguen a la cuenta a cualquier navegador. */
export async function syncReading(queryClient: QueryClient): Promise<void> {
  let timer = 0;

  async function save({ textSize, hideBots }: Reading): Promise<void> {
    try {
      await savePreferences({ text_size: textSize, hide_bots: hideBots });
    } catch {
      notify.error('Lo que cambiaste vale en este navegador, pero no se guardó en tu cuenta.');
    }
  }

  let hasChanged = false;
  watchReading(reading => {
    hasChanged = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void save(reading), SAVE_DELAY_MS);
  });

  // Sin respuesta queda lo de este navegador, hasta la próxima vez que se abra.
  const saved = await queryClient.fetchQuery(preferencesQuery()).catch(() => null);
  if (!saved || hasChanged) return;
  if (saved.text_size === null) {
    // La cuenta nunca lo guardó: sube lo que ya se había elegido aquí, si no es de otra.
    const earlier = getEarlierReading();
    if (earlier) await save(earlier);
    applyReading(earlier ?? NOTHING_CHOSEN);
    return;
  }
  applyReading({ textSize: saved.text_size, hideBots: saved.hide_bots });
}
