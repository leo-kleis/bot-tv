import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { withIdentity } from '@/lib/identity';

import { apiGet, apiPost, ignoredSchema, listOf, withQuery } from './client';

const channelSchema = z.object({
  channel_id: z.string(),
  login: z.string(),
  display_name: z.string(),
  role: z.enum(['moderator', 'vip', 'subscriber', 'none']),
  last_visited_at: z.string().nullable(),
  /** null si no está transmitiendo. */
  viewers: z.number().nullable(),
});
export type OtherChannel = z.infer<typeof channelSchema>;

const channelsSchema = z.object({
  /** Con qué cuenta de Twitch se entraría; null sin ninguna conectada. */
  used: z.object({ role: z.enum(['bot', 'broadcaster']), username: z.string() }).nullable(),
  favorites: listOf(channelSchema, 'los canales favoritos'),
  moderated: listOf(channelSchema, 'los canales donde moderas'),
  /** Por qué no se sabe dónde se modera; null si la lista está completa. */
  moderated_problem: z.string().nullable(),
  recent: listOf(channelSchema, 'los últimos canales'),
});

export const CHANNELS_KEY = ['channels'];

/** Los canales que se pueden abrir con un toque, y si están en vivo. */
export function channelsQuery() {
  return queryOptions({
    queryKey: CHANNELS_KEY,
    queryFn: ({ signal }) => apiGet('/api/channels', channelsSchema, signal),
  });
}

/** Lo que se escriba en él llega por la conexión en vivo. */
export function openChannel(name: string): Promise<unknown> {
  return apiPost('/api/channels/open', { name }, ignoredSchema);
}

export function leaveChannel(): Promise<unknown> {
  return apiPost('/api/channels/leave', {}, ignoredSchema);
}

/** Dirección de lo que es de un canal ajeno. */
export function channelPath(channelId: string): string {
  return `/api/channels/${encodeURIComponent(channelId)}`;
}

export function setFavorite(data: { channelId: string; isFavorite: boolean }): Promise<unknown> {
  return apiPost(
    `${channelPath(data.channelId)}/favorite`,
    { is_favorite: data.isFavorite },
    ignoredSchema
  );
}

/** Vacía la lista. No borra los mensajes guardados de esos canales. */
export function clearRecentChannels(): Promise<unknown> {
  return apiPost('/api/channels/recent/clear', {}, ignoredSchema);
}

export function sendToChannel(data: { channelId: string; message: string }): Promise<unknown> {
  return apiPost(`${channelPath(data.channelId)}/send`, { message: data.message }, ignoredSchema);
}

const chattersSchema = z.object({
  /** Puede ser mayor que la lista: en un canal grande no llegan todos. */
  total: z.number(),
  people: listOf(
    z.object({ user_id: z.string(), username: z.string(), display_name: z.string() }),
    'quién está en el canal'
  ),
});
export type Chatter = z.infer<typeof chattersSchema>['people'][number];

/** Twitch la actualiza con demora, y solo la entrega a los moderadores del canal. */
export function chattersQuery(channelId: string) {
  return queryOptions({
    queryKey: ['chatters', channelId],
    queryFn: ({ signal }) => apiGet(`${channelPath(channelId)}/chatters`, chattersSchema, signal),
  });
}

export type VisitAction =
  | { type: 'ban'; userId: string; reason: string }
  | { type: 'purge'; userId: string }
  | { type: 'delete'; messageId: string };

/** Solo siendo moderador: lo comprueba el servidor. */
export function moderateChannel(channelId: string, action: VisitAction): Promise<unknown> {
  const data =
    action.type === 'delete'
      ? { message_id: action.messageId }
      : { user_id: action.userId, reason: action.type === 'ban' ? action.reason : '' };
  return apiPost(`${channelPath(channelId)}/moderation/${action.type}`, data, ignoredSchema);
}

const visitedMessagesSchema = z.object({
  messages: listOf(
    z.object({ id: z.string(), message: z.string(), timestamp: z.string() }),
    'los mensajes de la persona'
  ),
  has_more: z.boolean(),
});

/** Lo que alguien escribió en ese canal mientras se tuvo abierto. */
export function visitedMessagesQuery(channelId: string, userId: string) {
  return infiniteQueryOptions({
    queryKey: ['visited-messages', channelId, userId],
    queryFn: ({ pageParam, signal }) =>
      apiGet(
        withQuery(`${channelPath(channelId)}/people/${encodeURIComponent(userId)}/messages`, {
          before: pageParam,
        }),
        visitedMessagesSchema,
        signal
      ),
    initialPageParam: '',
    getNextPageParam: page => (page.has_more ? page.messages.at(-1)?.timestamp : undefined),
    // Cada vez que se abre, con lo último.
    gcTime: 0,
  });
}

const preferencesSchema = z.object({
  is_saving: z.boolean(),
  days: z.number(),
  forgotten: listOf(
    z.object({
      user_id: z.string(),
      /** null si Twitch no respondió. */
      name: z.string().nullable(),
      since: z.string(),
    }),
    'las personas olvidadas'
  ),
});
export type VisitPreferences = z.infer<typeof preferencesSchema>;

export const VISIT_PREFERENCES_KEY = ['visit-preferences'];

/** Qué se guarda de los canales ajenos, y de quién no se guarda nada. */
export function visitPreferencesQuery() {
  return queryOptions({
    queryKey: VISIT_PREFERENCES_KEY,
    queryFn: ({ signal }) => apiGet('/api/preferences/channels', preferencesSchema, signal),
  });
}

export function saveVisitPreferences(data: { is_saving: boolean; days: number }): Promise<unknown> {
  return withIdentity(() => apiPost('/api/preferences/channels', data, ignoredSchema));
}

/** La foto de una persona o un canal ajeno, que la app no guarda. */
export function visitedPicture(userId: string): string {
  return `/api/channels/pictures/${encodeURIComponent(userId)}`;
}

/** Borra lo que escribió, en el canal propio y en otros, y no lo guarda más. */
export function forgetPerson(name: string): Promise<{ name: string }> {
  return withIdentity(() =>
    apiPost('/api/people/forget', { name }, z.object({ name: z.string() }))
  );
}

export function rememberPerson(userId: string): Promise<unknown> {
  return apiPost('/api/people/remember', { user_id: userId }, ignoredSchema);
}
