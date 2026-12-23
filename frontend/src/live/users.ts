import type { UserRef } from './chat';
import type { LiveEventData } from './events';
import { type ChannelUser, type ChannelUsers, LIMITS } from './state';

/** Busca a una persona por id o por nombre: puede haber llegado primero sin id. */
export function findUserKey(users: ChannelUsers, user: UserRef): string | null {
  if (user.user_id && users.has(user.user_id)) return user.user_id;
  if (users.has(user.username)) return user.username;
  const username = user.username.toLowerCase();
  for (const [key, entry] of users) {
    if (
      (user.user_id && entry.user_id === user.user_id) ||
      entry.username.toLowerCase() === username
    )
      return key;
  }
  return null;
}

/** Aplica cambios a una persona. Devuelve el mismo mapa si no está o si nada cambió. */
export function patchUser(
  users: ChannelUsers,
  user: UserRef,
  changes: (current: ChannelUser) => Partial<ChannelUser>
): ChannelUsers {
  const key = findUserKey(users, user);
  const current = key === null ? undefined : users.get(key);
  if (key === null || !current) return users;

  const patch = changes(current);
  const isSame = Object.entries(patch).every(
    ([field, value]) => current[field as keyof ChannelUser] === value
  );
  return isSame ? users : new Map(users).set(key, { ...current, ...patch });
}

function isSameArrival(current: ChannelUser, data: LiveEventData<'user_join'>): boolean {
  return (
    current.present &&
    current.timestamp === data.timestamp &&
    current.nickname === data.nickname &&
    current.role === data.role &&
    current.is_bot === data.is_bot &&
    current.is_moderator === data.is_moderator &&
    current.is_vip === data.is_vip &&
    current.is_subscriber === data.is_subscriber &&
    current.sub_tier === data.sub_tier &&
    current.display_name === data.display_name
  );
}

/** Registra que alguien está en el canal. También llega cuando cambian sus datos. */
export function addArrival(users: ChannelUsers, data: LiveEventData<'user_join'>): ChannelUsers {
  const key = data.user_id ?? data.username;
  const previousKey = findUserKey(users, data);
  const current = previousKey === null ? undefined : users.get(previousKey);
  if (current && previousKey === key && isSameArrival(current, data)) return users;

  const next = new Map(users);
  if (previousKey !== null && previousKey !== key) next.delete(previousKey);
  return next.set(key, {
    ...data,
    present: true,
    joinedAt: current?.joinedAt ?? data.timestamp,
    partedAt: null,
  });
}

/** Marca que alguien salió. Se conservan las últimas salidas, para saber quién estuvo. */
export function addDeparture(users: ChannelUsers, data: LiveEventData<'user_part'>): ChannelUsers {
  const key = findUserKey(users, data) ?? data.user_id ?? data.username;
  const current = users.get(key);
  if (current && !current.present && current.partedAt === data.timestamp) return users;

  const next = new Map(users).set(key, {
    ...(current ?? {
      ...data,
      is_bot: false,
      is_moderator: false,
      is_vip: false,
      is_subscriber: false,
      joinedAt: null,
    }),
    present: false,
    partedAt: data.timestamp,
  });

  const departed = [...next].filter(([, user]) => !user.present);
  const excess = departed.length - LIMITS.partedUsers;
  if (excess > 0) {
    departed
      .sort(([, a], [, b]) => (a.partedAt ?? '').localeCompare(b.partedAt ?? ''))
      .slice(0, excess)
      .forEach(([oldKey]) => next.delete(oldKey));
  }
  return next;
}
