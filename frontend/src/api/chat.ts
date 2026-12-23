import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { apiGet, apiPost, ignoredSchema, listOf } from './client';

const chatAccountSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  type: z.enum(['bot', 'broadcaster']),
});
export type ChatAccount = z.infer<typeof chatAccountSchema>;

export function chatAccountsQuery() {
  return queryOptions({
    queryKey: ['chat-accounts'],
    queryFn: ({ signal }) =>
      apiGet('/api/chat_accounts', listOf(chatAccountSchema, 'cuentas'), signal),
  });
}

export function sendChatMessage(input: { senderId: string; message: string }): Promise<unknown> {
  return apiPost(
    '/api/send_chat_message',
    { sender_id: input.senderId, message: input.message },
    ignoredSchema
  );
}

export function clearChat(): Promise<unknown> {
  return apiPost('/api/moderation/delete_message', { clear_all: true }, ignoredSchema);
}

export function deleteChatMessage(input: {
  username: string;
  messageId: string;
}): Promise<unknown> {
  return apiPost(
    '/api/moderation/delete_message',
    { username: input.username, message_id: input.messageId },
    ignoredSchema
  );
}
