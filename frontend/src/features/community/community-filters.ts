import type { FollowFilter, HistoryFilter, RoleFilter, UsersFilters, UsersSort } from '@/api/users';
import type { SelectOption } from '@/components/select-field';

export type RangeKind = 'followed' | 'unfollowed';
export type RangeEnd = 'after' | 'before';

export interface DateRange {
  after: string;
  before: string;
}

/** Los filtros de la lista menos el nombre, que se escribe aparte y llega con retraso. */
export interface ListFilters {
  isFollower: FollowFilter;
  role: RoleFilter;
  hasHistory: HistoryFilter;
  followed: DateRange;
  unfollowed: DateRange;
  sortBy: UsersSort;
  sortOrder: 'asc' | 'desc';
}

const NO_RANGE: DateRange = { after: '', before: '' };

export const DEFAULT_FILTERS: ListFilters = {
  isFollower: 'all',
  role: 'all',
  hasHistory: 'all',
  followed: NO_RANGE,
  unfollowed: NO_RANGE,
  sortBy: 'username',
  sortOrder: 'asc',
};

export const FOLLOW_OPTIONS: readonly SelectOption<FollowFilter>[] = [
  { value: 'all', label: 'Todos los usuarios' },
  { value: 'follower', label: 'Seguidor' },
  { value: 'not_follower', label: 'No seguidor' },
  { value: 'unfollower', label: 'Dejó de seguir' },
];

/** De un canal ajeno, Twitch solo dice quién lo sigue hoy. */
export const OTHER_FOLLOW_OPTIONS = FOLLOW_OPTIONS.filter(option => option.value !== 'unfollower');

export const ROLE_OPTIONS: readonly SelectOption<RoleFilter>[] = [
  { value: 'all', label: 'Todos los roles' },
  { value: 'moderator', label: 'Moderador' },
  { value: 'vip', label: 'VIP' },
  { value: 'subscriber', label: 'Suscriptor' },
  { value: 'bot', label: 'Bot' },
];

export const HISTORY_OPTIONS: readonly SelectOption<HistoryFilter>[] = [
  { value: 'all', label: 'Todos' },
  { value: 'with_history', label: 'Con historial' },
  { value: 'no_history', label: 'Sin historial' },
];

/** Hoy como AAAA-MM-DD, en hora local. */
export function todayString(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Cada estado de seguimiento solo admite el rango que le corresponde. */
function dropInapplicableRanges(filters: ListFilters): ListFilters {
  switch (filters.isFollower) {
    case 'follower':
      return { ...filters, unfollowed: NO_RANGE };
    case 'unfollower':
      return { ...filters, followed: NO_RANGE };
    case 'not_follower':
      return { ...filters, followed: NO_RANGE, unfollowed: NO_RANGE };
    default:
      return filters;
  }
}

export function withFollowState(filters: ListFilters, isFollower: FollowFilter): ListFilters {
  return dropInapplicableRanges({ ...filters, isFollower });
}

/**
 * Elegir una fecha fija el estado de seguimiento y completa el otro extremo: sin "hasta", hoy;
 * sin "desde", la misma fecha.
 */
export function withRangeDate(
  filters: ListFilters,
  kind: RangeKind,
  end: RangeEnd,
  value: string,
  today: string
): ListFilters {
  const current = filters[kind];
  const range: DateRange =
    end === 'after'
      ? { after: value, before: current.before || (value ? today : '') }
      : { after: current.after || value, before: value };

  const next: ListFilters =
    kind === 'followed' ? { ...filters, followed: range } : { ...filters, unfollowed: range };
  if (!value) return next;
  return withFollowState(next, kind === 'followed' ? 'follower' : 'unfollower');
}

/** Un segundo clic en la misma columna invierte el orden; otra columna parte de menor a mayor. */
export function withSort(filters: ListFilters, field: UsersSort): ListFilters {
  if (filters.sortBy === field) {
    return { ...filters, sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' };
  }
  return { ...filters, sortBy: field, sortOrder: 'asc' };
}

export function toQueryFilters(name: string, filters: ListFilters): UsersFilters {
  return {
    name,
    isFollower: filters.isFollower,
    role: filters.role,
    hasHistory: filters.hasHistory,
    followedAfter: filters.followed.after,
    followedBefore: filters.followed.before,
    unfollowedAfter: filters.unfollowed.after,
    unfollowedBefore: filters.unfollowed.before,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  };
}
