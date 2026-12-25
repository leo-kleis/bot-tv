import type { LiveEventData } from './events';

export const LIMITS = {
  chatMessages: 300,
  partedUsers: 200,
  agentConversations: 100,
  followerLabels: 500,
  toasts: 3,
  clips: 20,
} as const;

/** Eventos que se muestran como una línea dentro del chat. */
export const CHAT_LINE_EVENTS = [
  'twitch_follow',
  'twitch_raid',
  'twitch_subscribe',
  'twitch_sub_gift',
  'twitch_sub_message',
  'twitch_cheer',
  'twitch_points_redeem',
  'prediction_begin',
  'prediction_lock',
  'prediction_end',
  'twitch_ban',
  'twitch_unban',
  'twitch_chat_clear',
  'twitch_chat_clear_user',
  'twitch_message_delete',
  'user_nickname_updated',
  'user_role_updated',
  'clip_created',
] as const;
export type ChatLineType = (typeof CHAT_LINE_EVENTS)[number];

export type ChatMessage = LiveEventData<'chat_message'> & { kind: 'message'; uid: string };

export type ChatLine = {
  [T in ChatLineType]: {
    kind: 'line';
    uid: string;
    type: T;
    timestamp: string;
    data: LiveEventData<T>;
  };
}[ChatLineType];

export type ChatEntry = ChatMessage | ChatLine;

export type ChannelUser = Omit<LiveEventData<'user_join'>, 'timestamp'> & {
  timestamp: string;
  present: boolean;
  joinedAt: string | null;
  partedAt: string | null;
};
export type ChannelUsers = ReadonlyMap<string, ChannelUser>;

export interface StreamState {
  online: boolean;
  broadcasterName: string;
  title: string;
  category: string;
  viewerCount: number | null;
  startedAt: string | null;
}

export interface FollowersState {
  lastSync: LiveEventData<'follower_sync'> | null;
  progress: LiveEventData<'follower_progress'> | null;
  /** Altas y bajas vistas desde que se abrió la app. */
  newLabels: readonly string[];
  lostLabels: readonly string[];
  unread: number;
}

export interface AgentConversation {
  /** Propio de esta pantalla. La pregunta lo conserva cuando llega su respuesta. */
  uid: string;
  question: string;
  /** Si se preguntó desde otra pantalla, solo se sabe cuándo se respondió. */
  askedAt: string;
  /** Cuándo se respondió; hasta entonces, cuándo se preguntó. */
  timestamp: string;
  /** null mientras el agente responde. */
  response: string | null;
  model: string | null;
  /** El otro canal que se consultó; null si solo el propio. */
  channel: string | null;
}

export type ToastKind =
  'error' | 'warning' | 'success' | 'moderation' | 'follower_new' | 'follower_lost';

export interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
}

export interface BotStatus {
  /** `unknown` hasta que el servidor lo diga. */
  state: 'unknown' | LiveEventData<'bot_status'>['state'];
  message: string | null;
}

export interface VisitState {
  state: LiveEventData<'visit_status'>['state'];
  /** El canal ajeno que la cuenta tiene abierto, en cualquiera de sus pantallas. */
  visit: LiveEventData<'visit_status'>['visit'];
  messages: readonly ChatMessage[];
}

export interface LiveState {
  /** WebSocket abierto con el servidor. */
  connected: boolean;
  /** Terminó de llegar el historial de la sesión actual. */
  historyLoaded: boolean;
  /** Aún no se sabe si el servidor responde. */
  initialLoad: boolean;
  /** El servidor escucha quién entra y sale del chat de Twitch. */
  ircConnected: boolean;
  /** El bot se apagó desde esta interfaz. */
  exited: boolean;
  bot: BotStatus;
  stream: StreamState;
  chatMessages: readonly ChatEntry[];
  visit: VisitState;
  ircUsers: ChannelUsers;
  followers: FollowersState;
  clips: readonly LiveEventData<'clip_created'>[];
  agentConversations: readonly AgentConversation[];
  /** El canal ajeno por el que se le pregunta al agente. Sin él, o si se salió de él, el propio. */
  agentChannelId: string | null;
  toasts: readonly Toast[];
}

export function createInitialState(): LiveState {
  return {
    connected: false,
    historyLoaded: false,
    initialLoad: true,
    ircConnected: false,
    exited: false,
    bot: { state: 'unknown', message: null },
    stream: {
      online: false,
      broadcasterName: '',
      title: '',
      category: '',
      viewerCount: null,
      startedAt: null,
    },
    chatMessages: [],
    visit: { state: 'closed', visit: null, messages: [] },
    ircUsers: new Map(),
    followers: { lastSync: null, progress: null, newLabels: [], lostLabels: [], unread: 0 },
    clips: [],
    agentConversations: [],
    agentChannelId: null,
    toasts: [],
  };
}

let nextId = 1;

/** Identificador local. No usa crypto.randomUUID: no existe al abrir la app por http en la red. */
export function createId(prefix: string): string {
  return `${prefix}-${nextId++}`;
}

/** Agrega al final y descarta los más antiguos sobre el límite. */
export function appendLimited<T>(list: readonly T[], items: readonly T[], limit: number): T[] {
  return [...list, ...items].slice(-limit);
}
