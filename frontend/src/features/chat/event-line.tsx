import {
  Ban,
  BrushCleaning,
  CircleQuestionMark,
  Clapperboard,
  Eraser,
  Flag,
  Gem,
  Gift,
  Heart,
  KeyRound,
  Lock,
  type LucideIcon,
  MessagesSquare,
  Signature,
  Star,
  Ticket,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';

import { formatTime, safeHttpUrl } from '@/lib/format';
import { getRoles } from '@/lib/roles';
import { cn } from '@/lib/utils';
import type { ChatLine } from '@/live';

const TONES = {
  raid: 'bg-event-raid/5 [&>svg]:text-event-raid',
  sub: 'bg-event-sub/5 [&>svg]:text-event-sub',
  cheer: 'bg-event-cheer/5 [&>svg]:text-event-cheer',
  points: 'bg-event-points/5 [&>svg]:text-event-points',
  prediction: 'bg-event-prediction/5 [&>svg]:text-event-prediction',
  moderation: 'bg-destructive/5 [&>svg]:text-event-moderation',
} as const;

const STYLES: Record<ChatLine['type'], { icon: LucideIcon; tone: keyof typeof TONES }> = {
  twitch_follow: { icon: Heart, tone: 'sub' },
  twitch_raid: { icon: Users, tone: 'raid' },
  twitch_subscribe: { icon: Star, tone: 'sub' },
  twitch_sub_gift: { icon: Gift, tone: 'sub' },
  twitch_sub_message: { icon: MessagesSquare, tone: 'sub' },
  twitch_cheer: { icon: Gem, tone: 'cheer' },
  twitch_points_redeem: { icon: Ticket, tone: 'points' },
  prediction_begin: { icon: CircleQuestionMark, tone: 'prediction' },
  prediction_lock: { icon: Lock, tone: 'prediction' },
  prediction_end: { icon: Flag, tone: 'prediction' },
  twitch_ban: { icon: Ban, tone: 'moderation' },
  twitch_unban: { icon: KeyRound, tone: 'sub' },
  twitch_chat_clear: { icon: Trash2, tone: 'moderation' },
  twitch_chat_clear_user: { icon: BrushCleaning, tone: 'moderation' },
  twitch_message_delete: { icon: Eraser, tone: 'moderation' },
  user_nickname_updated: { icon: Signature, tone: 'sub' },
  user_role_updated: { icon: UserCog, tone: 'sub' },
  clip_created: { icon: Clapperboard, tone: 'sub' },
};

const ANONYMOUS = 'Anónimo';

/** Qué pasó, con los datos en negrita. */
function LineText({ line }: { line: ChatLine }) {
  switch (line.type) {
    case 'twitch_follow':
      return (
        <>
          <strong>{line.data.display_name}</strong> comenzó a seguir el canal!
        </>
      );
    case 'twitch_raid':
      return (
        <>
          <strong>{line.data.from_display_name}</strong> nos hizo raid con{' '}
          <strong>{line.data.viewer_count}</strong> espectadores!
        </>
      );
    case 'twitch_subscribe':
      return (
        <>
          <strong>{line.data.display_name}</strong> se suscribió en Tier{' '}
          <strong>{line.data.tier}</strong>
          {line.data.is_gift && ' (Regalo)'}!
        </>
      );
    case 'twitch_sub_gift': {
      const { is_anonymous, display_name, total, tier, cumulative_total } = line.data;
      return (
        <>
          <strong>{is_anonymous ? ANONYMOUS : display_name}</strong> regaló <strong>{total}</strong>{' '}
          subs de Tier <strong>{tier}</strong>
          {!!cumulative_total && ` (Total: ${cumulative_total})`}!
        </>
      );
    }
    case 'twitch_sub_message': {
      const { display_name, cumulative_months, streak_months, message } = line.data;
      return (
        <>
          <strong>{display_name}</strong> se resuscribió por <strong>{cumulative_months}</strong>{' '}
          meses
          {!!streak_months && ` (Racha: ${streak_months} meses)`}!{message && ` - "${message}"`}
        </>
      );
    }
    case 'twitch_cheer': {
      const { is_anonymous, display_name, bits, message } = line.data;
      return (
        <>
          <strong>{is_anonymous ? ANONYMOUS : display_name}</strong> envió <strong>{bits}</strong>{' '}
          bits!
          {message && ` - "${message}"`}
        </>
      );
    }
    case 'twitch_points_redeem': {
      const { display_name, reward_title, reward_cost, user_input } = line.data;
      return (
        <>
          <strong>{display_name}</strong> canjeó <strong>{reward_title}</strong> por{' '}
          <strong>{reward_cost}</strong> puntos!
          {user_input && ` ("${user_input}")`}
        </>
      );
    }
    case 'prediction_begin':
      return (
        <>
          Predicción iniciada: &quot;<strong>{line.data.title}</strong>&quot; - Opciones:{' '}
          {line.data.outcomes.join(', ')}
        </>
      );
    case 'prediction_lock':
      return (
        <>
          Apuestas cerradas para: &quot;<strong>{line.data.title}</strong>&quot;
        </>
      );
    case 'prediction_end': {
      const { title, winning_outcome_title, status } = line.data;
      return (
        <>
          Predicción finalizada: &quot;<strong>{title}</strong>&quot; -{' '}
          {winning_outcome_title ? (
            <>
              Ganador: <strong>{winning_outcome_title}</strong>
            </>
          ) : (
            `Estado: ${status}`
          )}
        </>
      );
    }
    case 'twitch_ban': {
      const { display_name, permanent, duration_seconds, moderator_name, reason } = line.data;
      return (
        <>
          <strong>{display_name}</strong> sancionado (
          {permanent ? 'Baneo permanente' : `Timeout de ${duration_seconds ?? 0}s`}) por{' '}
          <strong>{moderator_name}</strong>
          {reason && ` (Razón: "${reason}")`}.
        </>
      );
    }
    case 'twitch_unban':
      return (
        <>
          <strong>{line.data.display_name}</strong> desbaneado por{' '}
          <strong>{line.data.moderator_name}</strong>.
        </>
      );
    case 'twitch_chat_clear':
      return 'El chat fue limpiado por un moderador.';
    case 'twitch_chat_clear_user':
      return (
        <>
          Los mensajes de <strong>{line.data.display_name}</strong> fueron eliminados por un
          moderador.
        </>
      );
    case 'twitch_message_delete':
      return (
        <>
          Se eliminó un mensaje de <strong>{line.data.display_name}</strong>.
        </>
      );
    case 'user_nickname_updated':
      return (
        <>
          Se actualizó el apodo de <strong>{line.data.display_name}</strong> a:{' '}
          {line.data.nickname ? `"${line.data.nickname}"` : 'eliminado'}.
        </>
      );
    case 'user_role_updated': {
      const { display_name, is_moderator, is_vip, is_bot } = line.data;
      const roles = getRoles({ is_moderator, is_vip, is_bot }).map(role => role.label);
      return (
        <>
          Se actualizó la función de <strong>{display_name}</strong>: {roles.join(', ') || 'Visita'}
          .
        </>
      );
    }
    case 'clip_created': {
      const url = safeHttpUrl(line.data.url);
      return (
        <>
          ¡Nuevo clip generado!{' '}
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-link underline underline-offset-2 transition-colors hover:text-foreground"
            >
              {url}
            </a>
          )}
        </>
      );
    }
  }
}

/** Una línea del chat que no escribió nadie: un raid, una suscripción, una sanción. */
export function EventLine({ line }: { line: ChatLine }) {
  const { icon: Icon, tone } = STYLES[line.type];
  return (
    <div
      className={cn(
        'my-1 flex min-w-0 animate-message-in items-start gap-3 px-5 py-1.5 text-[0.95em] leading-[1.5] short:px-4 short:py-1',
        TONES[tone]
      )}
    >
      <time
        dateTime={line.timestamp}
        className="mt-0.5 shrink-0 text-[max(11px,0.75em)] text-muted-foreground tabular-nums"
      >
        {formatTime(line.timestamp)}
      </time>
      <Icon aria-hidden="true" className="mx-0.5 mt-1 size-3.75 shrink-0" />
      <p className="min-w-0 flex-1 text-[0.93em] wrap-anywhere">
        <LineText line={line} />
      </p>
    </div>
  );
}
