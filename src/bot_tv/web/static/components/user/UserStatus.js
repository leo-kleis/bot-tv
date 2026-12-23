import { html } from 'preact-setup';
import { formatDate, formatElapsed } from '/static/components/followers/followersUtils.js';

/**
 * @typedef {Object} UserStatusData
 * @property {boolean} [is_broadcaster]
 * @property {boolean} [is_moderator]
 * @property {boolean} [is_vip]
 * @property {boolean} [is_subscriber]
 * @property {string | null} [sub_tier]
 * @property {boolean} [is_bot]
 * @property {boolean} [is_banned]
 * @property {boolean} [is_follower]
 * @property {string | null} [followed_at]
 * @property {string | null} [unfollowed_at]
 */

/** @type {Record<string, string>} */
const SUB_TIER_LABELS = { 1000: 'Sub T1', 2000: 'Sub T2', 3000: 'Sub T3' };

/**
 * @typedef {{ tone: string, icon: string, label: string }} UserRole
 */

/**
 * Roles del usuario en el canal, cada uno con su icono y su color.
 *
 * @param {UserStatusData} user
 * @returns {UserRole[]}
 */
function getUserRoles(user) {
  return [
    user.is_moderator && { tone: 'moderator', icon: 'fa-shield-halved', label: 'Moderador' },
    user.is_vip && { tone: 'vip', icon: 'fa-gem', label: 'VIP' },
    user.is_subscriber && {
      tone: 'subscriber',
      icon: 'fa-star',
      label: SUB_TIER_LABELS[user.sub_tier || ''] || 'Sub',
    },
    user.is_bot && { tone: 'bot', icon: 'fa-robot', label: 'Bot' },
    user.is_banned && { tone: 'banned', icon: 'fa-ban', label: 'Baneado' },
  ].filter(role => typeof role === 'object');
}

/**
 * Roles para el chat, donde el evento marca al dueño y al bot en `role`.
 *
 * @param {UserStatusData & { role?: string }} user
 * @returns {UserRole[]}
 */
export function getChatRoles(user) {
  if (user.role === 'Broadcaster') {
    return [{ tone: 'owner', icon: 'fa-crown', label: 'Dueño del canal' }];
  }
  return getUserRoles({ ...user, is_bot: user.is_bot || user.role === 'Bot' });
}

/**
 * Iconos de rol que van antes del nombre en el chat y en la lista de usuarios.
 *
 * @param {Object} props
 * @param {UserRole[]} props.roles
 */
export function RoleIcons({ roles }) {
  if (roles.length === 0) return null;
  return html`
    <span class="role-icons">
      ${roles.map(
        role => html`
          <span key=${role.tone} class="role-icon is-${role.tone}" data-tooltip=${role.label}>
            <i class="fa-solid ${role.icon}" aria-hidden="true"></i>
            <span class="sr-only">${role.label}</span>
          </span>
        `
      )}
    </span>
  `;
}

/**
 * Roles del usuario en el canal: el color va en el icono y el nombre se lee como texto.
 *
 * @param {Object} props
 * @param {UserStatusData} props.user
 */
export function UserRoles({ user }) {
  const roles = getUserRoles(user);
  if (roles.length === 0) return null;

  return html`
    <div class="user-roles">
      ${roles.map(
        role => html`
          <span key=${role.tone} class="user-role is-${role.tone}">
            <i class="fa-solid ${role.icon}" aria-hidden="true"></i>${role.label}
          </span>
        `
      )}
    </div>
  `;
}

/** @param {UserStatusData} user */
function getFollowStatus(user) {
  if (user.is_broadcaster) {
    return { tone: 'owner', icon: 'fa-solid fa-crown', title: 'Dueño del canal', detail: '' };
  }
  if (user.is_follower) {
    const elapsed = formatElapsed(user.followed_at);
    return {
      tone: 'following',
      icon: 'fa-solid fa-heart',
      title: elapsed ? `Sigue hace ${elapsed}` : 'Sigue el canal',
      detail: user.followed_at ? `Desde ${formatDate(user.followed_at)}` : '',
    };
  }
  if (user.unfollowed_at) {
    const elapsed = formatElapsed(user.followed_at, user.unfollowed_at);
    return {
      tone: 'left',
      icon: 'fa-solid fa-heart-crack',
      title: elapsed ? `Dejó de seguir tras ${elapsed}` : 'Dejó de seguir',
      detail: user.followed_at
        ? `${formatDate(user.followed_at)} a ${formatDate(user.unfollowed_at)}`
        : formatDate(user.unfollowed_at),
    };
  }
  return { tone: 'none', icon: 'fa-regular fa-heart', title: 'Nunca ha seguido', detail: '' };
}

/**
 * Relación del usuario con el canal: el corazón de seguir de Twitch y cuánto ha durado.
 *
 * @param {Object} props
 * @param {UserStatusData} props.user
 */
export function FollowStatus({ user }) {
  const { tone, icon, title, detail } = getFollowStatus(user);
  return html`
    <div class="follow-status is-${tone}">
      <i class="follow-status-icon ${icon}" aria-hidden="true"></i>
      <div class="follow-status-text">
        <span class="follow-status-title">${title}</span>
        ${detail ? html`<span class="follow-status-detail">${detail}</span>` : null}
      </div>
    </div>
  `;
}
