import type { StreamSession } from '@/api/analytics';
import { formatDayMonth, formatNumber, formatTime } from '@/lib/format';

export const MS_PER_MINUTE = 60_000;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MAX_TITLE_LENGTH = 36;
const NO_VALUE = '—';

/** Número con separador de miles; "—" si no hay dato. */
export function formatCount(value: number | null | undefined): string {
  return value == null ? NO_VALUE : formatNumber(value);
}

/** 5025 -> "1h 23m 45s"; sin duración, "—". */
export function formatDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return NO_VALUE;
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = Math.floor(totalSeconds % SECONDS_PER_MINUTE);
  return hours > 0 ? `${hours}h ${minutes}m ${seconds}s` : `${minutes}m ${seconds}s`;
}

/** 43 -> "43 min"; 125 -> "2 h 5 min" */
export function formatMinutes(minutes: number): string {
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const rest = minutes % MINUTES_PER_HOUR;
  const hours = `${formatNumber(Math.floor(minutes / MINUTES_PER_HOUR))} h`;
  return rest > 0 ? `${hours} ${rest} min` : hours;
}

/** "En vivo · 23/12 18:48 — Título" */
export function sessionLabel(session: StreamSession): string {
  const liveTag = session.is_live ? 'En vivo · ' : '';
  const date = session.started_at
    ? `${formatDayMonth(session.started_at)} ${formatTime(session.started_at)}`
    : '';
  const rawTitle = session.title || 'Directo sin título';
  const title =
    rawTitle.length > MAX_TITLE_LENGTH ? `${rawTitle.slice(0, MAX_TITLE_LENGTH)}...` : rawTitle;
  return `${liveTag}${date} — ${title}`;
}

/** La sesión elegida; si no hay ninguna (o ya no existe), la que está en vivo y luego la más reciente. */
export function pickSession(
  sessions: readonly StreamSession[],
  chosenId: string
): StreamSession | undefined {
  return (
    sessions.find(session => session.stream_id === chosenId) ??
    sessions.find(session => session.is_live) ??
    sessions[0]
  );
}

interface PersonNames {
  username: string;
  display_name?: string | null | undefined;
  nickname?: string | null | undefined;
}

/** Apodo, si lo tiene; luego el nombre visible y al final el usuario. */
export function personName(person: PersonNames): string {
  return person.nickname || person.display_name || person.username;
}

/** El dato señalado por un tooltip de Recharts, que lo identifica con el índice en texto. */
export function itemAt<T>(
  items: readonly T[],
  activeIndex: string | null | undefined
): T | undefined {
  return activeIndex == null ? undefined : items[Number(activeIndex)];
}

/** "1 mensaje", "12 mensajes" */
export function messagesText(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? 'mensaje' : 'mensajes'}`;
}
