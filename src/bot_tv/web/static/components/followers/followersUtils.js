import { APP_LOCALE } from 'lib/utils';

export function formatDate(isoString) {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleDateString(APP_LOCALE, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return isoString;
  }
}

const DAY_MS = 86_400_000;
const DAYS_PER_MONTH = 30.44;
const DAYS_PER_YEAR = 365.25;

/**
 * Tiempo entre dos fechas en su unidad mayor ("10 días", "3 meses", "2 años").
 * @param {string | null | undefined} fromIso
 * @param {string | null | undefined} [toIso] - Si falta, se cuenta hasta ahora.
 * @returns {string}
 */
export function formatElapsed(fromIso, toIso) {
  if (!fromIso) return '';
  const from = new Date(fromIso).getTime();
  const to = toIso ? new Date(toIso).getTime() : Date.now();
  const days = Math.floor((to - from) / DAY_MS);
  if (!Number.isFinite(days) || days < 0) return '';
  if (days < 1) return 'menos de un día';
  if (days < DAYS_PER_MONTH) return days === 1 ? '1 día' : `${days} días`;
  if (days < DAYS_PER_YEAR) {
    const months = Math.floor(days / DAYS_PER_MONTH);
    return months === 1 ? '1 mes' : `${months} meses`;
  }
  const years = Math.floor(days / DAYS_PER_YEAR);
  return years === 1 ? '1 año' : `${years} años`;
}

export function getPageNumbers(current, total) {
  const pages = [];
  const maxVisible = 5;

  if (total <= maxVisible) {
    for (let i = 1; i <= total; i++) pages.push(i);
  } else {
    pages.push(1);

    let start = Math.max(2, current - 1);
    let end = Math.min(total - 1, current + 1);

    if (current <= 3) {
      end = 4;
    } else if (current >= total - 2) {
      start = total - 3;
    }

    if (start > 2) {
      pages.push('...');
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (end < total - 1) {
      pages.push('...');
    }

    pages.push(total);
  }
  return pages;
}

export function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const SELECT_OPTIONS = [
  { value: 'all', label: 'Todos los usuarios' },
  { value: 'follower', label: 'Seguidor' },
  { value: 'not_follower', label: 'No seguidor' },
  { value: 'unfollower', label: 'Dejó de seguir' },
];

export const ROLE_OPTIONS = [
  { value: 'all', label: 'Todos los roles' },
  { value: 'moderator', label: 'Moderador' },
  { value: 'vip', label: 'VIP' },
  { value: 'subscriber', label: 'Suscriptor' },
  { value: 'bot', label: 'Bot' },
];

export const HISTORY_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'with_history', label: 'Con historial' },
  { value: 'no_history', label: 'Sin historial' },
];
