import type { LiveEventData } from './events';
import {
  appendLimited,
  createId,
  type FollowersState,
  LIMITS,
  type LiveState,
  type Toast,
} from './state';

const MAX_NAMES = 2;

/** "[123] Nombre (23/12/26) - Apodo" -> "123" */
function labelId(label: string): string {
  return /^\[(\d+)\]/.exec(label)?.[1] ?? label;
}

/** "[123] Nombre (23/12/26) - Apodo" -> "Nombre" */
function labelName(label: string): string {
  return label.replace(/^\[\d+\]\s*/, '').split(' (')[0] || label;
}

/** Un solo aviso para todas las altas o bajas de una sincronización. */
function followerToast(labels: readonly string[], kind: 'follower_new' | 'follower_lost'): Toast[] {
  if (labels.length === 0) return [];
  const isNew = kind === 'follower_new';
  const names = labels.slice(0, MAX_NAMES).map(labelName);
  const others = labels.length - MAX_NAMES;
  const single = isNew ? 'comenzó a seguirte.' : 'dejó de seguirte.';
  const plural = isNew ? 'comenzaron a seguirte.' : 'dejaron de seguirte.';

  let who = names.join(' y ');
  if (others > 0) who = `${names.join(', ')} y ${others} más`;
  return [
    { id: createId('toast'), kind, message: `${who} ${labels.length === 1 ? single : plural}` },
  ];
}

function unseen(known: readonly string[], incoming: readonly string[]): string[] {
  const ids = new Set(known.map(labelId));
  return incoming.filter(label => !ids.has(labelId(label)));
}

/** Guarda el resultado de una sincronización y avisa solo de quienes no se habían visto. */
export function applyFollowerSync(
  state: LiveState,
  sync: LiveEventData<'follower_sync'>
): LiveState {
  const previous = state.followers;
  const synced: FollowersState = { ...previous, lastSync: sync, progress: null };
  // La primera sincronización trae a todos los seguidores: no son novedades.
  if (sync.is_first_sync) return { ...state, followers: synced };

  const gained = unseen(previous.newLabels, sync.new_labels);
  const lost = unseen(previous.lostLabels, sync.lost_labels);
  const toasts = [
    ...followerToast(gained, 'follower_new'),
    ...followerToast(lost, 'follower_lost'),
  ];

  return {
    ...state,
    toasts: toasts.length > 0 ? appendLimited(state.toasts, toasts, LIMITS.toasts) : state.toasts,
    followers: {
      ...synced,
      newLabels: appendLimited(previous.newLabels, gained, LIMITS.followerLabels),
      lostLabels: appendLimited(previous.lostLabels, lost, LIMITS.followerLabels),
      unread: previous.unread + gained.length + lost.length,
    },
  };
}
