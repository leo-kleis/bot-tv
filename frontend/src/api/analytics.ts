import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { channelPath } from './channels';
import { apiGet, listOf, withQuery } from './client';

const SESSIONS_LIMIT = 50;
const TOP_CHATTERS_LIMIT = 10;
const MESSAGES_PAGE_SIZE = 100;

/** Toda consulta de analíticas empieza con esta clave: invalidarla actualiza la vista completa. */
export const ANALYTICS_KEY = 'analytics';

/** De qué canal son los datos: null es el propio; si no, el ajeno que está abierto. */
export type AnalyticsChannel = string | null;

function analyticsPath(channelId: AnalyticsChannel, name: string): string {
  return channelId === null
    ? `/api/analytics/${name}`
    : `${channelPath(channelId)}/analytics/${name}`;
}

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

export function streamSessionsQuery(channelId: AnalyticsChannel = null) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'sessions'],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'stream_sessions'), { limit: SESSIONS_LIMIT }),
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
    queryKey: [ANALYTICS_KEY, null, 'overview', streamId],
    queryFn: ({ signal }) =>
      apiGet(withQuery('/api/analytics/overview', { stream_id: streamId }), overviewSchema, signal),
  });
}

const otherOverviewSchema = z.object({
  is_live: z.boolean(),
  started_at: z.string(),
  /** Entre qué horas se vio, y cuántos de esos minutos quedaron sin datos. */
  seen_from: z.string().nullable(),
  seen_until: z.string(),
  missing_minutes: z.number(),
  heard_minutes: z.number(),
  /** Un moderador limpió el chat durante el directo: lo anterior ya no está. */
  cleared_at: z.string().nullable(),
  peak_viewers: z.number().nullable(),
  avg_viewers: z.number().nullable(),
  total_messages: z.number(),
  /** Sobre los minutos escuchados; null si no se escuchó ninguno. */
  messages_per_minute: z.number().nullable(),
  unique_chatters: z.number(),
});
export type OtherOverview = z.infer<typeof otherOverviewSchema>;

/** Las cifras de un directo de un canal ajeno, y cuánto de él se alcanzó a ver. */
export function otherOverviewQuery(channelId: string, streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'overview', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'overview'), { stream_id: streamId }),
        otherOverviewSchema,
        signal
      ),
    enabled: streamId !== '',
  });
}

const viewerPointSchema = z.object({
  /** null en un minuto sin datos. */
  viewer_count: z.number().nullable(),
  recorded_at: z.string(),
  stream_minute: z.number().nullish(),
});
export type ViewerPoint = z.infer<typeof viewerPointSchema>;

export function viewersTimelineQuery(channelId: AnalyticsChannel, streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'viewers', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'viewers_timeline'), { stream_id: streamId }),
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
  /** Solo de un canal ajeno: con cero, no es que nadie hablara, es que no se escuchó. */
  heard_minutes: z.number().optional(),
});
export type ChatBucket = z.infer<typeof chatBucketSchema>;

export const CHAT_INTERVALS = [5, 15, 30, 60] as const;
export type ChatInterval = (typeof CHAT_INTERVALS)[number];

export function chatActivityQuery(
  channelId: AnalyticsChannel,
  streamId: string,
  intervalMinutes: ChatInterval
) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'chat-activity', streamId, intervalMinutes],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'chat_activity'), {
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

/** Sin directo elegido, cuenta los mensajes de las últimas 24 horas del canal propio. */
export function topChattersQuery(channelId: AnalyticsChannel, streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'top-chatters', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'top_chatters'), {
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
    queryKey: [ANALYTICS_KEY, null, 'events', streamId],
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
interface SessionMessagesFilter {
  streamId: string;
  since?: string | null;
  until?: string | null;
  userId?: string | null;
}

export function sessionMessagesQuery(channelId: AnalyticsChannel, filter: SessionMessagesFilter) {
  return infiniteQueryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'messages', filter],
    queryFn: ({ signal, pageParam }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'messages'), {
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
  /** null si hubo más de los que se alcanzan a leer. */
  new_count: z.number().nullable(),
  /** null en un canal ajeno: Twitch no dice quién dejó de seguir. */
  lost_count: z.number().nullable(),
});

export function followerEventsQuery(channelId: AnalyticsChannel, streamId: string) {
  return queryOptions({
    queryKey: [ANALYTICS_KEY, channelId, 'followers', streamId],
    queryFn: ({ signal }) =>
      apiGet(
        withQuery(analyticsPath(channelId, 'followers_events'), { stream_id: streamId }),
        followerEventsSchema,
        signal
      ),
    enabled: streamId !== '',
  });
}
