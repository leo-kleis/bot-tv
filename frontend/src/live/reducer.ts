import { addLine, addMessage, updateMessagesOf, type UserRef } from './chat';
import type { LiveEvent, LiveEventData } from './events';
import { applyFollowerSync } from './followers';
import {
  appendLimited,
  createId,
  LIMITS,
  type LiveState,
  type Toast,
  type ToastKind,
} from './state';
import { addArrival, addDeparture, patchUser } from './users';
import { addVisitedMessage, applyVisitStatus, removeVisitedMessages } from './visit';

/** Cambios que nacen en la interfaz, no en el servidor. */
export type UiAction =
  | { type: 'connection/opened' }
  | { type: 'connection/closed' }
  | { type: 'history/loaded' }
  | { type: 'bot/exited' }
  | { type: 'stream/saved'; title: string; category: string }
  | { type: 'followers/seen' }
  | { type: 'agent/asked'; question: string; timestamp: string }
  | { type: 'agent/failed'; question: string; timestamp: string; message: string }
  | { type: 'agent/cleared' }
  | { type: 'agent/channel'; channelId: string | null }
  | { type: 'toast/added'; kind: ToastKind; message: string }
  | { type: 'toast/removed'; id: string };

export type LiveAction = LiveEvent | UiAction;

/** El rol escrito sigue a la marca de bot, salvo que ya diga otra cosa. */
function roleForBot(role: string, isBot: boolean): string {
  if (isBot) return 'Bot';
  return role === 'Bot' ? 'Visita' : role;
}

/** Al seguir el canal, el rol pasa a ser la fecha; el dueño y los bots conservan el suyo. */
function roleForFollower(role: string, isBot: boolean, followRole: string): string {
  if (role === 'Broadcaster' || role === 'Bot' || isBot) return role;
  return followRole || role;
}

/** Cambia el rol escrito de una persona en la lista del canal y en sus mensajes. */
function changeRole(
  state: LiveState,
  user: UserRef,
  roleOf: (role: string, isBot: boolean) => string,
  flags: Partial<
    Pick<
      LiveEventData<'user_role_updated'>,
      `is_${string}` & keyof LiveEventData<'user_role_updated'>
    >
  >
): Pick<LiveState, 'ircUsers' | 'chatMessages'> {
  return {
    ircUsers: patchUser(state.ircUsers, user, current => ({
      ...flags,
      role: roleOf(current.role, flags.is_bot ?? current.is_bot),
    })),
    chatMessages: updateMessagesOf(state.chatMessages, user, message => {
      const next = {
        ...message,
        ...flags,
        role: roleOf(message.role, flags.is_bot ?? message.is_bot),
      };
      const isSame =
        next.role === message.role &&
        next.is_bot === message.is_bot &&
        next.is_moderator === message.is_moderator &&
        next.is_vip === message.is_vip &&
        next.is_subscriber === message.is_subscriber;
      return isSame ? message : next;
    }),
  };
}

function updateStream(state: LiveState, changes: Partial<LiveState['stream']>): LiveState {
  return { ...state, stream: { ...state.stream, ...changes } };
}

function addToast(state: LiveState, toast: Toast): LiveState {
  return { ...state, toasts: appendLimited(state.toasts, [toast], LIMITS.toasts) };
}

function applyFollow(state: LiveState, data: LiveEventData<'twitch_follow'>): LiveState {
  const changed = changeRole(state, data, (role, bot) => roleForFollower(role, bot, data.role), {});
  const chatMessages = addLine(changed.chatMessages, 'twitch_follow', data);
  const next = { ...state, ...changed, chatMessages };
  // Al reconectar, el servidor repite el historial: quien ya está en el chat no se avisa otra vez.
  if (chatMessages === changed.chatMessages) return next;
  return addToast(next, {
    id: createId('toast'),
    kind: 'follower_new',
    message: `${data.display_name || data.username || 'Alguien'} comenzó a seguir el canal.`,
  });
}

function applyAgentAnswer(state: LiveState, data: LiveEventData<'agent_response'>): LiveState {
  const index = state.agentConversations.findLastIndex(
    item => item.question === data.question && item.response === null
  );
  const pending = state.agentConversations[index];
  const answer = { ...data, channel: data.channel ?? null };
  if (pending) {
    const answered = { ...pending, ...answer };
    return { ...state, agentConversations: state.agentConversations.with(index, answered) };
  }
  if (state.agentConversations.some(item => item.timestamp === data.timestamp)) return state;
  const received = { ...answer, uid: createId('agent'), askedAt: data.timestamp };
  return {
    ...state,
    agentConversations: appendLimited(
      state.agentConversations,
      [received],
      LIMITS.agentConversations
    ),
  };
}

function applyClip(state: LiveState, clip: LiveEventData<'clip_created'>): LiveState {
  const known = state.clips.some(item => item.url === clip.url);
  return {
    ...state,
    clips: known ? state.clips : [clip, ...state.clips].slice(0, LIMITS.clips),
    chatMessages: addLine(state.chatMessages, 'clip_created', clip),
  };
}

/** Calcula el estado siguiente. Si nada cambia devuelve el mismo, y ninguna vista se redibuja. */
export function reduce(state: LiveState, action: LiveAction): LiveState {
  switch (action.type) {
    case 'connection/opened':
      return { ...state, connected: true, exited: false, initialLoad: false };
    case 'connection/closed':
      if (!state.connected && !state.historyLoaded && !state.initialLoad) return state;
      return { ...state, connected: false, historyLoaded: false, initialLoad: false };
    case 'history/loaded':
      return state.historyLoaded ? state : { ...state, historyLoaded: true };
    case 'bot/exited':
      return { ...state, exited: true };
    case 'bot_status': {
      const bot = { state: action.data.state, message: action.data.message };
      if (state.bot.state === bot.state && state.bot.message === bot.message) return state;
      if (bot.state === 'running' || bot.state === 'starting') return { ...state, bot };
      // Sin el bot no se sabe si el canal sigue en vivo ni quién está: mejor nada que datos viejos.
      return {
        ...updateStream(state, { online: false, viewerCount: null, startedAt: null }),
        bot,
        ircConnected: false,
        ircUsers: new Map(),
      };
    }

    case 'chat_message': {
      const chatMessages = addMessage(state.chatMessages, action.data);
      return chatMessages === state.chatMessages ? state : { ...state, chatMessages };
    }
    case 'user_join': {
      const ircUsers = addArrival(state.ircUsers, action.data);
      return ircUsers === state.ircUsers ? state : { ...state, ircUsers };
    }
    case 'user_part': {
      const ircUsers = addDeparture(state.ircUsers, action.data);
      return ircUsers === state.ircUsers ? state : { ...state, ircUsers };
    }
    case 'user_role_updated': {
      const { is_bot, is_moderator, is_vip, is_subscriber } = action.data;
      const flags = { is_bot, is_moderator, is_vip, is_subscriber };
      const changed = changeRole(state, action.data, roleForBot, flags);
      const chatMessages = addLine(changed.chatMessages, action.type, action.data);
      return { ...state, ...changed, chatMessages };
    }
    case 'user_nickname_updated': {
      const { nickname } = action.data;
      const renamed = updateMessagesOf(state.chatMessages, action.data, message =>
        message.nickname === nickname ? message : { ...message, nickname }
      );
      return {
        ...state,
        ircUsers: patchUser(state.ircUsers, action.data, () => ({ nickname })),
        chatMessages: addLine(renamed, action.type, action.data),
      };
    }

    case 'stream_online':
      return updateStream(state, {
        online: true,
        broadcasterName: action.data.broadcaster_name,
        // Vacío significa que Twitch no respondió: se conserva lo último conocido.
        title: action.data.title || state.stream.title,
        category: action.data.category || state.stream.category,
        startedAt: action.data.started_at,
      });
    case 'stream_offline':
      return updateStream(state, {
        online: false,
        broadcasterName: action.data.broadcaster_name || state.stream.broadcasterName,
        title: action.data.title || state.stream.title,
        category: action.data.category || state.stream.category,
        viewerCount: null,
        startedAt: null,
      });
    case 'stream_update':
      return updateStream(state, {
        broadcasterName: action.data.broadcaster_name || state.stream.broadcasterName,
        title: action.data.title,
        category: action.data.category,
      });
    case 'stream/saved':
      return updateStream(state, { title: action.title, category: action.category });
    case 'viewer_update':
      if (state.stream.viewerCount === action.data.count) return state;
      return updateStream(state, { viewerCount: action.data.count });

    case 'follower_sync':
      return applyFollowerSync(state, action.data);
    case 'follower_progress':
      return { ...state, followers: { ...state.followers, progress: action.data } };
    case 'followers/seen':
      if (state.followers.unread === 0) return state;
      return { ...state, followers: { ...state.followers, unread: 0 } };
    case 'twitch_follow':
      return applyFollow(state, action.data);

    case 'clip_created':
      return applyClip(state, action.data);

    case 'agent/asked': {
      const { question, timestamp } = action;
      const asked = {
        uid: createId('agent'),
        question,
        askedAt: timestamp,
        timestamp,
        response: null,
        model: null,
        channel: null,
      };
      return {
        ...state,
        agentConversations: appendLimited(
          state.agentConversations,
          [asked],
          LIMITS.agentConversations
        ),
      };
    }
    case 'agent/failed':
      return applyAgentAnswer(state, {
        question: action.question,
        timestamp: action.timestamp,
        response: `Error: ${action.message}`,
        model: 'error',
      });
    case 'agent_response':
      return applyAgentAnswer(state, action.data);
    case 'agent/cleared':
      return state.agentConversations.length === 0 ? state : { ...state, agentConversations: [] };

    case 'agent/channel':
      return { ...state, agentChannelId: action.channelId };

    case 'toast/added': {
      const { kind, message } = action;
      // Un aviso repetido reemplaza al anterior en vez de apilarse.
      const others = state.toasts.filter(item => item.kind !== kind || item.message !== message);
      return addToast({ ...state, toasts: others }, { id: createId('toast'), kind, message });
    }
    case 'toast/removed': {
      const toasts = state.toasts.filter(item => item.id !== action.id);
      return toasts.length === state.toasts.length ? state : { ...state, toasts };
    }

    case 'irc_status':
      if (state.ircConnected === action.data.connected) return state;
      return { ...state, ircConnected: action.data.connected };

    case 'twitch_raid':
    case 'twitch_subscribe':
    case 'twitch_sub_gift':
    case 'twitch_sub_message':
    case 'twitch_cheer':
    case 'twitch_points_redeem':
    case 'prediction_begin':
    case 'prediction_lock':
    case 'prediction_end':
    case 'twitch_ban':
    case 'twitch_unban':
    case 'twitch_chat_clear':
    case 'twitch_chat_clear_user':
    case 'twitch_message_delete': {
      const chatMessages = addLine(state.chatMessages, action.type, action.data);
      return chatMessages === state.chatMessages ? state : { ...state, chatMessages };
    }

    case 'visit_status': {
      const left = action.data.visit === null ? state.visit.visit?.channel_id : undefined;
      return {
        ...state,
        visit: applyVisitStatus(state.visit, action.data),
        // Al salir del canal se vuelve a preguntar por el propio.
        agentChannelId: left === state.agentChannelId ? null : state.agentChannelId,
      };
    }
    case 'visited_message':
      return { ...state, visit: addVisitedMessage(state.visit, action.data) };
    case 'visited_delete': {
      const { channel_id: channelId, message_id: id } = action.data;
      return {
        ...state,
        visit: removeVisitedMessages(state.visit, channelId, message => message.uid === id),
      };
    }
    case 'visited_clear': {
      const { channel_id: channelId, user_id: userId } = action.data;
      return {
        ...state,
        visit: removeVisitedMessages(
          state.visit,
          channelId,
          message => userId === null || message.user_id === userId
        ),
      };
    }

    // Llegan, pero la interfaz no los muestra.
    case 'prediction_progress':
      return state;
  }
}
