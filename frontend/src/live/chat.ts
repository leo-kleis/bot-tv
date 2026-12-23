import type { LiveEventData } from './events';
import {
  appendLimited,
  type ChatEntry,
  type ChatLine,
  type ChatLineType,
  type ChatMessage,
  createId,
  LIMITS,
} from './state';

function isSameMessage(entry: ChatEntry, message: LiveEventData<'chat_message'>): boolean {
  if (entry.kind !== 'message') return false;
  if (entry.id && message.id) return entry.id === message.id;
  return (
    entry.timestamp === message.timestamp &&
    entry.username === message.username &&
    entry.text === message.text
  );
}

/** Agrega un mensaje. El historial se repite al reconectar: los ya vistos no se duplican. */
export function addMessage(
  entries: readonly ChatEntry[],
  message: LiveEventData<'chat_message'>
): readonly ChatEntry[] {
  if (entries.some(entry => isSameMessage(entry, message))) return entries;
  const uid = message.id ?? createId('message');
  return appendLimited(entries, [{ ...message, kind: 'message', uid }], LIMITS.chatMessages);
}

/** Agrega la línea de un evento, una sola vez por tipo y hora. */
export function addLine<T extends ChatLineType>(
  entries: readonly ChatEntry[],
  type: T,
  data: LiveEventData<T>
): readonly ChatEntry[] {
  const { timestamp } = data;
  const seen = entries.some(
    entry => entry.kind === 'line' && entry.type === type && entry.timestamp === timestamp
  );
  if (seen) return entries;
  // `type` y `data` vienen del mismo evento; TypeScript no conserva ese vínculo al juntarlos.
  const line = { kind: 'line', uid: createId('line'), type, timestamp, data } as ChatLine;
  return appendLimited(entries, [line], LIMITS.chatMessages);
}

export interface UserRef {
  user_id: string | null;
  username: string;
}

/** Cambia los mensajes de una persona. Devuelve la misma lista si ninguno cambió. */
export function updateMessagesOf(
  entries: readonly ChatEntry[],
  user: UserRef,
  update: (message: ChatMessage) => ChatMessage
): readonly ChatEntry[] {
  const username = user.username.toLowerCase();
  let changed = false;
  const next = entries.map(entry => {
    if (entry.kind !== 'message') return entry;
    const isAuthor =
      (user.user_id && entry.user_id === user.user_id) || entry.username.toLowerCase() === username;
    if (!isAuthor) return entry;
    const updated = update(entry);
    if (updated !== entry) changed = true;
    return updated;
  });
  return changed ? next : entries;
}
