export interface RoleFlags {
  is_moderator?: boolean;
  is_vip?: boolean;
  is_subscriber?: boolean;
  is_bot?: boolean;
  is_banned?: boolean;
  sub_tier?: string | null;
}

export interface UserRole {
  id: 'owner' | 'moderator' | 'vip' | 'subscriber' | 'bot' | 'banned';
  label: string;
}

const SUBSCRIBER_LABELS: Record<string, string> = {
  '1000': 'Sub T1',
  '2000': 'Sub T2',
  '3000': 'Sub T3',
};

/** Roles de una persona en el canal, en el orden en que se muestran. */
export function getRoles(user: RoleFlags): UserRole[] {
  const roles: UserRole[] = [];
  if (user.is_moderator) roles.push({ id: 'moderator', label: 'Moderador' });
  if (user.is_vip) roles.push({ id: 'vip', label: 'VIP' });
  if (user.is_subscriber) {
    roles.push({ id: 'subscriber', label: SUBSCRIBER_LABELS[user.sub_tier ?? ''] ?? 'Sub' });
  }
  if (user.is_bot) roles.push({ id: 'bot', label: 'Bot' });
  if (user.is_banned) roles.push({ id: 'banned', label: 'Baneado' });
  return roles;
}

/** Roles en el chat, donde el servidor marca al dueño y al bot en el texto `role`. */
export function getChatRoles(user: RoleFlags & { role: string }): UserRole[] {
  if (user.role === 'Broadcaster') return [{ id: 'owner', label: 'Dueño del canal' }];
  return getRoles({ ...user, is_bot: user.is_bot || user.role === 'Bot' });
}
