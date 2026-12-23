import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { apiGet, listOf, withQuery } from './client';

const SESSIONS_LIMIT = 50;
const TOP_CHATTERS_LIMIT = 10;
const MESSAGES_PAGE_SIZE = 100;

/** Toda consulta de analíticas empieza con esta clave: invalidarla actualiza la vista completa. */
export const ANALYTICS_KEY = 'analytics';

const sessionSchema = z.object({
  stream_id: z.string(),
  title: z.string().nullish(),
  category_name: z.string().nullish(),
  is_live: z.boolean(),
  started_at: z.string().nullish(),
  ended_at: z.string().nullish(),
  peak_viewers: z.number().nullish(),
});
export type StreamSession = z.infer<typeof sessionSchema>;

export function streamSessionsQuery() {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'sessions'],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery('/api/analytics/stream_sessions', { limit: SESSIONS_LIMIT }),
        listOf(sessionSchema, 'directos'),
        signal
      ),
  });
}

const overviewSchema = z.object({
  stream_id: z.string().nullable(),
  is_live: z.boolean(),
  duration_seconds: z.number(),
  peak_viewers: z.number().nullable(),
  avg_viewers: z.number().nullable(),
  total_messages: z.number(),
  messages_per_minute: z.number(),
  total_events: z.number(),
  /** Resumen ya redactado por el servidor: "2 raids · 350 bits". */
  events_detail: z.string(),
  new_followers: z.number(),
  lost_followers: z.number(),
  net_followers: z.number(),
});
export type AnalyticsOverview = z.infer<typeof overviewSchema>;

/** Sin directo elegido, el servidor responde con el más reciente. */
export function analyticsOverviewQuery(streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'overview', streamId],
    queryFn: ({ signal }) =>
      apiGet(withQuery('/api/analytics/overview', { stream_id: streamId }), overviewSchema, signal),
  });
}

const viewerPointSchema = z.object({
  viewer_count: z.number(),
  recorded_at: z.string(),
  stream_minute: z.number().nullish(),
});
export type ViewerPoint = z.infer<typeof viewerPointSchema>;

export function viewersTimelineQuery(streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'viewers', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery('/api/analytics/viewers_timeline', { stream_id: streamId }),
        listOf(viewerPointSchema, 'espectadores'),
        signal
      ),
    enabled: streamId !== '',
  });
}

const chatBucketSchema = z.object({
  bucket_start: z.string(),
  bucket_end: z.string().nullish(),
  stream_minute: z.number().nullish(),
  message_count: z.number(),
  unique_chatters: z.number().default(0),
});
export type ChatBucket = z.infer<typeof chatBucketSchema>;

export const CHAT_INTERVALS = [5, 15, 30, 60] as const;
export type ChatInterval = (typeof CHAT_INTERVALS)[number];

export function chatActivityQuery(streamId: string, intervalMinutes: ChatInterval) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'chat-activity', streamId, intervalMinutes],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery('/api/analytics/chat_activity', {
          stream_id: streamId,
          interval_minutes: intervalMinutes,
        }),
        listOf(chatBucketSchema, 'actividad del chat'),
        signal
      ),
    enabled: streamId !== '',
  });
}

const topChatterSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  display_name: z.string().nullish(),
  nickname: z.string().nullish(),
  msg_count: z.number(),
});
export type TopChatter = z.infer<typeof topChatterSchema>;

/** Sin directo elegido, cuenta los mensajes de las últimas 24 horas. */
export function topChattersQuery(streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'top-chatters', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery('/api/analytics/top_chatters', {
          stream_id: streamId,
          period: streamId ? null : '24h',
          limit: TOP_CHATTERS_LIMIT,
        }),
        listOf(topChatterSchema, 'usuarios más activos'),
        signal
      ),
  });
}

const eventSummarySchema = z.object({
  event_type: z.string(),
  reward_title: z.string().nullish(),
  event_count: z.number(),
  /** Espectadores de raids, bits o puntos gastados, según el tipo. */
  total_metric_value: z.number().nullish(),
});
export type EventSummary = z.infer<typeof eventSummarySchema>;

const optionalText = z.string().nullish().catch(null);
const optionalNumber = z.number().nullish().catch(null);

/** Contenido guardado de cada evento: los campos presentes dependen de su tipo. */
const eventDataSchema = z.object({
  user_name: optionalText,
  display_name: optionalText,
  from_broadcaster: optionalText,
  from_display_name: optionalText,
  anonymous: z.boolean().nullish().catch(null),
  viewer_count: optionalNumber,
  bits: optionalNumber,
  tier: optionalText,
  total: optionalNumber,
  cumulative_months: optionalNumber,
  streak_months: optionalNumber,
  reward_title: optionalText,
  reward_cost: optionalNumber,
});

const timelineEventSchema = z.object({
  id: z.number(),
  event_type: z.string(),
  event_data: eventDataSchema.catch(eventDataSchema.parse({})),
  timestamp: z.string(),
  stream_minute: z.number().nullish(),
});
export type TimelineEvent = z.infer<typeof timelineEventSchema>;

const streamEventsSchema = z.object({
  summary: listOf(eventSummarySchema, 'resumen de eventos'),
  timeline: listOf(timelineEventSchema, 'cronología de eventos'),
});
export type StreamEvents = z.infer<typeof streamEventsSchema>;

export function streamEventsQuery(streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'events', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery('/api/analytics/stream_events', { stream_id: streamId }),
        streamEventsSchema,
        signal
      ),
    enabled: streamId !== '',
  });
}

const sessionMessageSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  username: z.string(),
  display_name: z.string().nullish(),
  nickname: z.string().nullish(),
  message: z.string(),
  timestamp: z.string(),
});
export type SessionMessage = z.infer<typeof sessionMessageSchema>;

const sessionMessagesSchema = z.object({
  messages: listOf(sessionMessageSchema, 'mensajes del directo'),
  total: z.number(),
  has_more: z.boolean(),
});

/** Selección del panel de mensajes: un intervalo del directo o una persona. */
export interface SessionMessagesFilter {
  streamId: string;
  since?: string | null;
  until?: string | null;
  userId?: string | null;
}

export function sessionMessagesQuery(filter: SessionMessagesFilter) {
  return infiniteQueryOptions({
    queryKey: [ANALYTICS_KEY, 'messages', filter],
    queryFn: ({ signal, pageParam }) =>
      apiGet(
        withQuery('/api/analytics/messages', {
          stream_id: filter.streamId,
          limit: MESSAGES_PAGE_SIZE,
          offset: pageParam,
          since: filter.since,
          until: filter.until,
          user_id: filter.userId,
        }),
        sessionMessagesSchema,
        signal
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.has_more ? pages.reduce((count, page) => count + page.messages.length, 0) : undefined,
    enabled: filter.streamId !== '',
  });
}

const followerEventSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  display_name: z.string().nullish(),
  nickname: z.string().nullish(),
  event_kind: z.enum(['follow', 'unfollow']),
  timestamp: z.string(),
});
export type FollowerEvent = z.infer<typeof followerEventSchema>;

const followerEventsSchema = z.object({
  events: listOf(followerEventSchema, 'movimientos de seguidores'),
  new_count: z.number(),
  lost_count: z.number(),
});

export function followerEventsQuery(streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, 'followers', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery('/api/analytics/followers_events', { stream_id: streamId }),
        followerEventsSchema,
        signal
      ),
    enabled: streamId !== '',
  });
}
