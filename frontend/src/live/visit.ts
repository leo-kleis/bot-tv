import type { LiveEventData } from './events';
import { appendLimited, type ChatMessage, LIMITS, type VisitState } from './state';

/** Con la forma de un mensaje del canal propio: se dibuja con las mismas piezas. */
function toChatMessage(message: LiveEventData<'visited_message'>): ChatMessage {
  const { is_broadcaster: isOwner, ...rest } = message;
  return {
    ...rest,
    kind: 'message',
    uid: message.id,
    nickname: null,
    role: isOwner ? 'Broadcaster' : 'Visita',
    is_bot: false,
  };
}

export function applyVisitStatus(
  current: VisitState,
  { state, visit, messages }: LiveEventData<'visit_status'>
): VisitState {
  const isSame = visit?.channel_id === current.visit?.channel_id;
  const kept = isSame ? current.messages : [];
  return { state, visit, messages: messages?.map(toChatMessage) ?? kept };
}

export function addVisitedMessage(
  current: VisitState,
  message: LiveEventData<'visited_message'>
): VisitState {
  if (current.visit?.channel_id !== message.channel_id) return current;
  if (current.messages.some(item => item.uid === message.id)) return current;
  const added = [toChatMessage(message)];
  return { ...current, messages: appendLimited(current.messages, added, LIMITS.chatMessages) };
}

/** Lo que se borra en Twitch deja de verse. */
export function removeVisitedMessages(
  current: VisitState,
  channelId: string,
  isGone: (message: ChatMessage) => boolean
): VisitState {
  if (current.visit?.channel_id !== channelId) return current;
  return { ...current, messages: current.messages.filter(message => !isGone(message)) };
}
