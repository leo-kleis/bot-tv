import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { channelPath } from './channels';
import { ApiError, apiGet, apiPost, ignoredSchema, listOf, withQuery } from './client';

export const USERS_PAGE_SIZE = 50;
const MESSAGES_PAGE_SIZE = 50;

const flag = z.boolean().default(false);

const channelUserSchema = z.object({
  user_id: z.string().nullish(),
  username: z.string(),
  display_name: z.string().nullish(),
  nickname: z.string().nullish(),
  is_bot: flag,
  is_moderator: flag,
  is_vip: flag,
  is_subscriber: flag,
  is_follower: flag,
  is_broadcaster: flag,
  sub_tier: z.string().nullish(),
  followed_at: z.string().nullish(),
  unfollowed_at: z.string().nullish(),
  message_count: z.number().default(0),
  /** Falso en un canal ajeno muy grande: no estar en la lista no dice que no siga. */
  is_follow_known: z.boolean().default(true),
});
export type ChannelUser = z.infer<typeof channelUserSchema>;

const totalsSchema = z.object({
  followers: z.number(),
  /** De un canal muy grande se leen solo los más recientes. */
  followers_read: z.number(),
  are_followers_complete: z.boolean(),
  writers: z.number(),
  messages: z.number(),
});
export type CommunityTotals = z.infer<typeof totalsSchema>;

const usersPageSchema = z.object({
  users: listOf(channelUserSchema, 'usuarios'),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  /** Solo de un canal ajeno: los del propio llegan por la sincronización. */
  totals: totalsSchema.optional(),
});

export type FollowFilter = 'all' | 'follower' | 'not_follower' | 'unfollower';
export type RoleFilter = 'all' | 'moderator' | 'vip' | 'subscriber' | 'bot';
export type HistoryFilter = 'all' | 'with_history' | 'no_history';
export type UsersSort = 'username' | 'role' | 'follow_date';

/** Filtros de la lista. Las fechas van como AAAA-MM-DD; vacío o 'all' significa sin filtro. */
export interface UsersFilters {
  name: string;
  isFollower: FollowFilter;
  role: RoleFilter;
  hasHistory: HistoryFilter;
  followedAfter: string;
  followedBefore: string;
  unfollowedAfter: string;
  unfollowedBefore: string;
  sortBy: UsersSort;
  sortOrder: 'asc' | 'desc';
}

function chosen(value: string): string {
  return value === 'all' ? '' : value;
}

/** Las personas del canal propio o, con `channelId`, del ajeno que está abierto. */
export function usersQuery(filters: UsersFilters, page: number, channelId?: string) {
  const isOther = channelId !== undefined;
  return queryOptions({
    // Con otra clave: los cambios de un perfil propio se copian a todo lo que empieza con 'users'.
    queryKey: isOther ? ['channel-people', channelId, filters, page] : ['users', filters, page],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(isOther ? `${channelPath(channelId)}/people` : '/api/users', {
          name: filters.name.trim(),
          is_follower: chosen(filters.isFollower),
          role: chosen(filters.role),
          has_history: chosen(filters.hasHistory),
          followed_after: filters.followedAfter,
          followed_before: filters.followedBefore,
          unfollowed_after: filters.unfollowedAfter,
          unfollowed_before: filters.unfollowedBefore,
          sort_by: filters.sortBy,
          sort_order: filters.sortOrder,
          limit: USERS_PAGE_SIZE,
          page,
        }),
        usersPageSchema,
        signal
      ),
  });
}

const channelPersonSchema = channelUserSchema.omit({ sub_tier: true, unfollowed_at: true });

/** Alguien en un canal ajeno donde se modera; null si no lo sigue ni ha escrito ahí. */
export function channelPersonQuery(channelId: string, userId: string) {
  return queryOptions({
    queryKey: ['channel-person', channelId, userId],
    queryFn: async ({ signal }) => {
      try {
        const path = `${channelPath(channelId)}/people/${encodeURIComponent(userId)}`;
        return await apiGet(path, channelPersonSchema, signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
}

const userDetailSchema = channelUserSchema.omit({ message_count: true, sub_tier: true }).extend({
  is_banned: flag,
  ban_permanent: flag,
  ban_expires_at: z.string().nullish(),
  ban_reason: z.string().nullish(),
});
export type UserDetail = z.infer<typeof userDetailSchema>;

export function userDetailQuery(username: string) {
  return queryOptions({
    queryKey: ['user-detail', username],
    queryFn: ({ signal }) =>
      apiGet(`/api/users/${encodeURIComponent(username)}/detail`, userDetailSchema, signal),
  });
}

const userMessageSchema = z.object({
  id: z.string().nullish(),
  message: z.string(),
  timestamp: z.string(),
});
export type UserMessage = z.infer<typeof userMessageSchema>;

const userMessagesSchema = z.object({
  messages: listOf(userMessageSchema, 'mensajes del usuario'),
  total: z.number(),
  has_more: z.boolean(),
  offset: z.number(),
});

interface MessageFilters {
  search: string;
  since: string;
  until: string;
}

/** Historial de un usuario: cada página trae mensajes más antiguos, del más nuevo al más viejo. */
export function userMessagesQuery(username: string, filters: MessageFilters) {
  return infiniteQueryOptions({
    queryKey: ['user-messages', username, filters],
    queryFn: ({ signal, pageParam }) =>
      apiGet(
        withQuery(`/api/users/${encodeURIComponent(username)}/messages`, {
          limit: MESSAGES_PAGE_SIZE,
          offset: pageParam,
          search: filters.search,
          since: filters.since,
          until: filters.until,
        }),
        userMessagesSchema,
        signal
      ),
    initialPageParam: 0,
    getNextPageParam: last => (last.has_more ? last.offset + last.messages.length : undefined),
  });
}

const nicknameSchema = z.object({ username: z.string(), nickname: z.string().nullable() });

/** Un apodo vacío elimina el actual. */
export function setNickname(input: { username: string; nickname: string }) {
  return apiPost(
    '/api/set_nickname',
    { username: input.username, nickname: input.nickname.trim() || null },
    nicknameSchema
  );
}

const userRolesSchema = z.object({
  username: z.string(),
  is_bot: flag,
  is_moderator: flag,
  is_vip: flag,
  is_subscriber: flag,
});
type UserRoles = z.infer<typeof userRolesSchema>;

/** Consulta en Twitch los roles vigentes del usuario y los guarda. */
export function syncUserRoles(username: string): Promise<UserRoles> {
  return apiPost('/api/sync_user_roles', { username }, userRolesSchema);
}

export function updateUserRoles(input: {
  username: string;
  is_bot: boolean;
  is_moderator: boolean;
  is_vip: boolean;
}): Promise<UserRoles> {
  return apiPost('/api/update_user_roles', input, userRolesSchema);
}

export function banUser(input: { username: string; reason: string }): Promise<unknown> {
  const reason = input.reason.trim();
  return apiPost(
    '/api/moderation/ban',
    reason ? { username: input.username, reason } : { username: input.username },
    ignoredSchema
  );
}

export function unbanUser(username: string): Promise<unknown> {
  return apiPost('/api/moderation/unban', { username }, ignoredSchema);
}

/** Borra sus mensajes recientes en Twitch con una suspensión de un segundo. */
export function purgeUser(username: string): Promise<unknown> {
  return apiPost('/api/moderation/purge', { username }, ignoredSchema);
}

export function syncFollowers(): Promise<unknown> {
  return apiPost('/api/sync_followers', {}, ignoredSchema);
}
