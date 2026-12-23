import type { StreamEvents, TimelineEvent } from '@/api/analytics';
import { formatExactDateTime, formatNumber } from '@/lib/format';

import { MS_PER_MINUTE } from './helpers';

const MAX_RECENT_USERS = 3;
const REWARD_EVENT = 'channel_points';
/** El mismo nombre con que el servidor agrupa los canjes sin título. */
const DEFAULT_REWARD = 'Recompensa';
const NO_DATE = '—';

const EVENT_LABELS: Record<string, string> = {
  subscription_gift: 'Regalos de sub',
  subscription_message: 'Resubs',
  subscription: 'Suscripciones',
  cheer: 'Bits / Cheers',
  raid: 'Raids',
  prediction: 'Predicciones',
  follow: 'Seguidores',
};

/** El mismo color de cada evento que usa el chat (variables de styles/index.css). */
const EVENT_COLORS: Record<string, string> = {
  subscription_gift: 'var(--event-gift)',
  subscription_message: 'var(--event-resub)',
  subscription: 'var(--event-sub)',
  cheer: 'var(--event-cheer)',
  raid: 'var(--event-raid)',
  prediction: 'var(--event-prediction)',
  follow: 'var(--success)',
};

/**
 * Colores de las recompensas: los de gráfico y evento que ningún otro evento usa. `--chart-2` a
 * `--chart-5` repiten los de sub, bits, raids y puntos, así que tras los tres primeros se agregan
 * dos colores de rol para que cuatro o cinco canjes no se confundan.
 */
const REWARD_COLORS = [
  'var(--event-points)',
  'var(--event-moderation)',
  'var(--chart-1)',
  'var(--role-vip)',
  'var(--role-subscriber)',
];
const FALLBACK_COLOR = 'var(--ring)';

export interface EventSegment {
  key: string;
  eventType: string;
  label: string;
  color: string;
  count: number;
  metricTotal: number;
  recentUsers: string[];
  lastMoment: string;
}

export interface TimelineItem {
  id: string;
  color: string;
  label: string;
  user: string;
  detail: string;
  timestamp: string;
  momentText: string;
}

/** Unidad de lo que suma cada tipo de evento. */
export function metricUnit(eventType: string): string {
  if (eventType === 'cheer') return 'bits';
  if (eventType === 'raid') return 'espectadores';
  return 'pts';
}

function rewardTitle(event: TimelineEvent): string {
  return event.event_data.reward_title?.trim() || DEFAULT_REWARD;
}

function segmentKey(eventType: string, reward: string | null): string {
  return `${eventType}:${reward ?? ''}`;
}

function eventUser(event: TimelineEvent): string {
  const data = event.event_data;
  return (
    data.display_name ||
    data.from_display_name ||
    data.user_name ||
    data.from_broadcaster ||
    (data.anonymous ? 'Anónimo' : '')
  );
}

function tierText(tier: string | null | undefined): string {
  const value = tier?.trim() ?? '';
  if (value === '1000' || value === '1') return 'Tier 1';
  if (value === '2000' || value === '2') return 'Tier 2';
  if (value === '3000' || value === '3') return 'Tier 3';
  return value.toLowerCase().includes('prime') ? 'Prime' : value;
}

function eventDetail(event: TimelineEvent): string {
  const data = event.event_data;
  switch (event.event_type.toLowerCase()) {
    case 'cheer':
      return data.bits ? `${formatNumber(data.bits)} bits` : '';
    case 'raid':
      return data.viewer_count ? `${formatNumber(data.viewer_count)} espectadores` : '';
    case REWARD_EVENT:
      return data.reward_cost ? `${formatNumber(data.reward_cost)} pts` : '';
    case 'subscription_gift': {
      const total = data.total ?? 0;
      return [
        total > 0 ? `${total} ${total === 1 ? 'sub regalada' : 'subs regaladas'}` : '',
        tierText(data.tier),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    case 'subscription':
    case 'subscription_message': {
      const months = data.cumulative_months ?? data.streak_months ?? 0;
      return [tierText(data.tier), months > 0 ? `${months} ${months === 1 ? 'mes' : 'meses'}` : '']
        .filter(Boolean)
        .join(' · ');
    }
    default:
      return '';
  }
}

/** "23/12/26 18:48:05 · Min 42": cuándo ocurrió y en qué minuto del directo. */
function eventMoment(event: TimelineEvent, startedAt: string | null | undefined): string {
  const date = formatExactDateTime(event.timestamp);
  const hasDate = date !== NO_DATE;
  let minute: number | null = null;
  if (event.stream_minute != null) {
    minute = Math.max(0, Math.floor(event.stream_minute));
  } else if (startedAt && hasDate) {
    const elapsed = new Date(event.timestamp).getTime() - new Date(startedAt).getTime();
    if (Number.isFinite(elapsed)) minute = Math.max(0, Math.floor(elapsed / MS_PER_MINUTE));
  }
  if (hasDate && minute !== null) return `${date} · Min ${minute}`;
  if (hasDate) return date;
  return minute !== null ? `Min ${minute}` : '';
}

/** Un segmento por tipo de evento y, en los canjes, uno por recompensa. */
export function buildSegments(
  events: StreamEvents,
  startedAt: string | null | undefined
): EventSegment[] {
  let rewardIndex = 0;
  const segments: EventSegment[] = [];

  for (const item of events.summary) {
    const eventType = item.event_type.toLowerCase();
    if (!eventType || item.event_count <= 0) continue;

    const reward = eventType === REWARD_EVENT ? item.reward_title || DEFAULT_REWARD : null;
    let color = EVENT_COLORS[eventType];
    if (!color) {
      color = REWARD_COLORS[rewardIndex % REWARD_COLORS.length] ?? FALLBACK_COLOR;
      rewardIndex += 1;
    }

    // Los últimos tres usuarios y el último momento salen de la cronología, de atrás hacia adelante.
    const recentUsers: string[] = [];
    let lastMoment = '';
    for (const event of events.timeline.toReversed()) {
      if (event.event_type.toLowerCase() !== eventType) continue;
      if (reward !== null && rewardTitle(event) !== reward) continue;
      if (!lastMoment) lastMoment = eventMoment(event, startedAt);
      const user = eventUser(event);
      if (user && !recentUsers.includes(user) && recentUsers.length < MAX_RECENT_USERS) {
        recentUsers.push(user);
      }
      if (lastMoment && recentUsers.length >= MAX_RECENT_USERS) break;
    }

    segments.push({
      key: segmentKey(eventType, reward),
      eventType,
      label: reward ?? EVENT_LABELS[eventType] ?? eventType,
      color,
      count: item.event_count,
      metricTotal: item.total_metric_value ?? 0,
      recentUsers,
      lastMoment,
    });
  }
  return segments;
}

export function buildTimeline(
  events: StreamEvents,
  segments: readonly EventSegment[],
  startedAt: string | null | undefined
): TimelineItem[] {
  const colors = new Map(segments.map(segment => [segment.key, segment.color]));
  return events.timeline.map(event => {
    const eventType = event.event_type.toLowerCase();
    const reward = eventType === REWARD_EVENT ? rewardTitle(event) : null;
    return {
      id: String(event.id),
      color: colors.get(segmentKey(eventType, reward)) ?? FALLBACK_COLOR,
      label: reward ?? EVENT_LABELS[eventType] ?? eventType,
      user: eventUser(event),
      detail: eventDetail(event),
      timestamp: event.timestamp,
      momentText: eventMoment(event, startedAt),
    };
  });
}
