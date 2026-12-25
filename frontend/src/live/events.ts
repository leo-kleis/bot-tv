import { z } from 'zod';

const timestamp = z.string();
const flag = z.boolean().default(false);
const color = z
  .tuple([z.number(), z.number(), z.number()])
  .nullish()
  .transform(value => value ?? null);

const person = { username: z.string(), display_name: z.string() };
/** Quien regala o anima puede ser anónimo. */
const maybeAnonymous = {
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  is_anonymous: flag,
};
const roles = { is_bot: flag, is_moderator: flag, is_vip: flag, is_subscriber: flag };

const channelUserSchema = z.object({
  ...person,
  user_id: z.string().nullable(),
  nickname: z.string().nullable(),
  color_rgb: color,
  /** "Broadcaster", "Bot", "Visita" o la fecha desde que sigue el canal (DD/MM/AA). */
  role: z.string(),
  timestamp,
});

const streamInfoSchema = z.object({
  broadcaster_name: z.string(),
  title: z.string(),
  category: z.string(),
  timestamp,
});

const visitRoleSchema = z.enum(['moderator', 'vip', 'subscriber', 'none']);
/** El rol más alto que se tiene en un canal ajeno. */
export type VisitRole = z.infer<typeof visitRoleSchema>;

const visitedMessageSchema = z.object({
  ...person,
  channel_id: z.string(),
  id: z.string(),
  user_id: z.string(),
  color_rgb: color,
  text: z.string(),
  is_broadcaster: flag,
  is_moderator: flag,
  is_vip: flag,
  is_subscriber: flag,
  emotes: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
  timestamp,
});

export const botStateSchema = z.enum(['stopped', 'starting', 'running', 'failed']);

/** Un esquema por evento del servidor: los mismos nombres de EVENT_TYPE_MAP en ws_handler.py. */
const eventSchemas = {
  chat_message: channelUserSchema.extend({
    ...roles,
    user_id: z.string(),
    id: z.string().nullable(),
    text: z.string(),
    /** Emotes propios de Twitch que aparecen en el texto. */
    emotes: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
  }),
  user_join: channelUserSchema.extend({ ...roles, sub_tier: z.string().nullish() }),
  user_part: channelUserSchema,
  user_role_updated: z.object({ ...person, ...roles, user_id: z.string(), timestamp }),
  user_nickname_updated: z.object({
    ...person,
    user_id: z.string(),
    nickname: z.string().nullable(),
    timestamp,
  }),
  stream_online: streamInfoSchema.extend({ started_at: z.string().nullable() }),
  stream_offline: streamInfoSchema,
  stream_update: streamInfoSchema,
  viewer_update: z.object({ count: z.number(), diff: z.number().nullable(), timestamp }),
  follower_sync: z.object({
    new_count: z.number(),
    lost_count: z.number(),
    total: z.number(),
    /** Con la forma "[id] Nombre (DD/MM/AA) - Apodo". */
    new_labels: z.array(z.string()),
    lost_labels: z.array(z.string()),
    is_first_sync: z.boolean(),
    timestamp,
  }),
  follower_progress: z.object({ count: z.number(), total: z.number(), timestamp }),
  agent_response: z.object({
    question: z.string(),
    response: z.string(),
    model: z.string(),
    /** El otro canal que se consultó para responder. */
    channel: z.string().nullish(),
    timestamp,
  }),
  clip_created: z.object({ url: z.string(), broadcaster_name: z.string(), timestamp }),
  twitch_follow: z.object({
    ...person,
    user_id: z.string(),
    followed_at: z.string(),
    role: z.string(),
    timestamp,
  }),
  twitch_raid: z.object({
    from_username: z.string(),
    from_display_name: z.string(),
    viewer_count: z.number(),
    timestamp,
  }),
  twitch_subscribe: z.object({ ...person, tier: z.string(), is_gift: z.boolean(), timestamp }),
  twitch_sub_gift: z.object({
    ...maybeAnonymous,
    tier: z.string(),
    total: z.number(),
    cumulative_total: z.number().nullable(),
    timestamp,
  }),
  twitch_sub_message: z.object({
    ...person,
    tier: z.string(),
    cumulative_months: z.number(),
    streak_months: z.number().nullable(),
    message: z.string(),
    timestamp,
  }),
  twitch_cheer: z.object({ ...maybeAnonymous, bits: z.number(), message: z.string(), timestamp }),
  twitch_points_redeem: z.object({
    ...person,
    reward_title: z.string(),
    reward_cost: z.number(),
    user_input: z.string(),
    timestamp,
  }),
  prediction_begin: z.object({
    title: z.string(),
    outcomes: z.array(z.string()),
    locks_at: z.string(),
    timestamp,
  }),
  prediction_progress: z.object({ title: z.string(), locks_at: z.string(), timestamp }),
  prediction_lock: z.object({ title: z.string(), timestamp }),
  prediction_end: z.object({
    title: z.string(),
    status: z.string(),
    winning_outcome_title: z.string().nullable(),
    timestamp,
  }),
  twitch_ban: z.object({
    ...person,
    moderator_name: z.string(),
    reason: z.string().nullable(),
    permanent: z.boolean(),
    duration_seconds: z.number().nullable(),
    timestamp,
  }),
  twitch_unban: z.object({ ...person, moderator_name: z.string(), timestamp }),
  twitch_chat_clear: z.object({ timestamp }),
  twitch_chat_clear_user: z.object({ ...person, timestamp }),
  twitch_message_delete: z.object({ ...person, message_text: z.string(), timestamp }),
  irc_status: z.object({ connected: z.boolean(), timestamp }),
  bot_status: z.object({
    state: botStateSchema,
    /** Por qué no está en marcha. */
    message: z.string().nullable(),
    timestamp,
  }),
  visit_status: z.object({
    state: z.enum(['open', 'reconnecting', 'closed']),
    /** El canal ajeno abierto. */
    visit: z
      .object({
        channel_id: z.string(),
        login: z.string(),
        display_name: z.string(),
        picture: z.string().nullable(),
        role: visitRoleSchema,
        /** Con qué cuenta de Twitch se lee y se escribe. */
        as_id: z.string(),
        as_login: z.string(),
        opened_at: z.string(),
      })
      .nullable(),
    /** Todo lo escrito desde que se abrió; null si solo cambió el estado o el rol. */
    messages: z.array(visitedMessageSchema).nullable(),
    timestamp,
  }),
  visited_message: visitedMessageSchema,
  visited_delete: z.object({ channel_id: z.string(), message_id: z.string(), timestamp }),
  /** Sin persona, se limpió el chat completo. */
  visited_clear: z.object({ channel_id: z.string(), user_id: z.string().nullable(), timestamp }),
} satisfies Record<string, z.ZodType>;

type EventSchemas = typeof eventSchemas;
export type LiveEventType = keyof EventSchemas;
export type LiveEventData<T extends LiveEventType> = z.output<EventSchemas[T]>;

/** Unión con una variante por evento: al revisar `type`, TypeScript sabe qué trae `data`. */
export type LiveEvent = {
  [T in LiveEventType]: { type: T; data: LiveEventData<T> };
}[LiveEventType];

const messageSchema = z.object({ type: z.string(), data: z.unknown().optional() });
/** Lo primero que llega: qué versión de la interfaz entrega el servidor. */
const helloSchema = z.object({ build: z.string() });
const batchSchema = z.array(z.unknown());

function isEventType(type: string): type is LiveEventType {
  return Object.hasOwn(eventSchemas, type);
}

function parseEvent(type: string, data: unknown): LiveEvent | null {
  if (!isEventType(type)) {
    console.warn(`Evento desconocido: ${type}`);
    return null;
  }
  const parsed = eventSchemas[type].safeParse(data);
  if (!parsed.success) {
    console.warn(`Se descartó un evento ${type}`, z.prettifyError(parsed.error));
    return null;
  }
  // El esquema elegido por `type` garantiza la forma de `data`; TypeScript no une ambos solo.
  return { type, data: parsed.data } as LiveEvent;
}

/** Lo que puede llegar por el WebSocket. */
export type ServerMessage =
  | { kind: 'events'; events: LiveEvent[] }
  | { kind: 'hello'; build: string }
  | { kind: 'history_end' }
  | { kind: 'reload' };

/** Interpreta un mensaje del servidor; null si no se entiende. */
export function parseServerMessage(raw: string): ServerMessage | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const message = messageSchema.safeParse(json);
  if (!message.success) return null;

  const { type, data } = message.data;
  if (type === 'dev_reload') return { kind: 'reload' };
  if (type === 'history_end') return { kind: 'history_end' };
  if (type === 'hello') {
    const hello = helloSchema.safeParse(data);
    return hello.success ? { kind: 'hello', build: hello.data.build } : null;
  }
  if (type === 'history_batch') {
    const events = (batchSchema.safeParse(data).data ?? []).flatMap(item => {
      const entry = messageSchema.safeParse(item);
      const event = entry.success ? parseEvent(entry.data.type, entry.data.data) : null;
      return event ? [event] : [];
    });
    return { kind: 'events', events };
  }
  const event = parseEvent(type, data);
  return event && { kind: 'events', events: [event] };
}
