import { Crown, Heart, HeartCrack, type LucideIcon } from 'lucide-react';

import { formatDate, formatElapsed } from '@/lib/format';
import { cn } from '@/lib/utils';

interface FollowFlags {
  is_broadcaster?: boolean;
  is_follower?: boolean;
  followed_at?: string | null | undefined;
  unfollowed_at?: string | null | undefined;
  /** Falso si no se alcanzó a saber si sigue el canal. */
  is_follow_known?: boolean;
}

interface FollowSummary {
  icon: LucideIcon;
  /** Color del icono; el estado siempre se lee también como palabras (FND-006). */
  iconClass: string;
  title: string;
  detail: string;
  isFaint: boolean;
}

function describeAbsence(isKnown: boolean, isOther: boolean): string {
  if (!isKnown) return 'Sin dato de seguimiento';
  // De un canal ajeno se sabe cómo está hoy, no si alguna vez siguió.
  return isOther ? 'No sigue el canal' : 'Nunca ha seguido';
}

function summarize(user: FollowFlags, isOther: boolean): FollowSummary {
  if (user.is_broadcaster) {
    return {
      icon: Crown,
      iconClass: 'fill-current text-warning',
      title: 'Dueño del canal',
      detail: '',
      isFaint: false,
    };
  }
  if (user.is_follower) {
    const elapsed = formatElapsed(user.followed_at);
    return {
      icon: Heart,
      iconClass: 'fill-current text-success',
      title: elapsed ? `Sigue hace ${elapsed}` : 'Sigue el canal',
      detail: user.followed_at ? `Desde ${formatDate(user.followed_at)}` : '',
      isFaint: false,
    };
  }
  if (user.unfollowed_at) {
    const elapsed = formatElapsed(user.followed_at, user.unfollowed_at);
    return {
      icon: HeartCrack,
      iconClass: 'text-role-banned',
      title: elapsed ? `Dejó de seguir tras ${elapsed}` : 'Dejó de seguir',
      detail: user.followed_at
        ? `${formatDate(user.followed_at)} a ${formatDate(user.unfollowed_at)}`
        : formatDate(user.unfollowed_at),
      isFaint: false,
    };
  }
  return {
    icon: Heart,
    iconClass: 'text-muted-foreground',
    title: describeAbsence(user.is_follow_known ?? true, isOther),
    detail: '',
    isFaint: true,
  };
}

/** Relación de la persona con el canal: el corazón de seguir de Twitch y cuánto ha durado. */
export function FollowStatus({
  user,
  isOther = false,
}: {
  user: FollowFlags;
  /** Es de la comunidad de un canal ajeno. */
  isOther?: boolean;
}) {
  const { icon: Icon, iconClass, title, detail, isFaint } = summarize(user, isOther);
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <Icon aria-hidden="true" className={cn('mt-0.75 size-4 shrink-0', iconClass)} />
      <div className="flex min-w-0 flex-col gap-px">
        <span
          className={cn(
            'text-body-sm',
            isFaint ? 'text-muted-foreground' : 'font-medium text-foreground'
          )}
        >
          {title}
        </span>
        {detail && <span className="text-micro text-muted-foreground tabular-nums">{detail}</span>}
      </div>
    </div>
  );
}
