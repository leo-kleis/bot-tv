import type { InfiniteData } from '@tanstack/react-query';

import type { UserMessage } from '@/api/users';

export interface HistoryMessage extends UserMessage {
  /** Único en la lista aunque dos mensajes compartan hora y no traigan id. */
  key: string;
}

interface HistoryPage {
  messages: UserMessage[];
}

/**
 * La API entrega cada página del más nuevo al más viejo y la siguiente página es más antigua:
 * se lee como un chat, con lo más viejo arriba y lo más nuevo abajo.
 */
export function chronological(data: InfiniteData<HistoryPage> | undefined): HistoryMessage[] {
  if (!data) return [];
  const seen = new Map<string, number>();
  return data.pages
    .toReversed()
    .flatMap(page => page.messages.toReversed())
    .map(message => {
      const base = message.id ?? message.timestamp;
      const repeats = seen.get(base) ?? 0;
      seen.set(base, repeats + 1);
      return { ...message, key: repeats === 0 ? base : `${base}-${repeats}` };
    });
}
