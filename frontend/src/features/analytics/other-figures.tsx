import { Clock, MessagesSquare, RadioTower, UserPlus, Users } from 'lucide-react';

import type { OtherOverview } from '@/api/analytics';
import { formatNumber, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

import { Figure, FIGURE_BUTTON_CLASS, FIGURE_CLASS, FigureBody, FigureLink } from './figures';
import { formatCount } from './helpers';
import { CARD_CLASS, OTHER_FIGURES_GRID_CLASS } from './layout';

interface OtherFiguresProps {
  overview: OtherOverview;
  /** Quienes empezaron a seguir en ese directo y siguen hoy; null si no se sabe cuántos. */
  newFollowers: number | null;
  onOpenFollowers: () => void;
  className?: string;
}

/** Las cuatro cifras de un directo ajeno. Los eventos y quién dejó de seguir, Twitch no los da. */
export function OtherFigures({
  overview,
  newFollowers,
  onOpenFollowers,
  className,
}: OtherFiguresProps) {
  const isLive = overview.is_live;
  return (
    <div className={cn(OTHER_FIGURES_GRID_CLASS, className)}>
      <Figure
        // Que se dejara de ver no quiere decir que terminara.
        label={isLive ? 'Estado' : 'Visto hasta'}
        icon={isLive ? RadioTower : Clock}
        iconClassName="text-muted-foreground"
        value={isLive ? 'En vivo' : formatTime(overview.seen_until)}
        valueClassName={isLive ? 'text-success' : undefined}
        className={isLive ? 'border-success/35' : undefined}
      >
        <span>Empezó a las {formatTime(overview.started_at)}</span>
      </Figure>

      <Figure
        label="Pico de espectadores"
        icon={Users}
        iconClassName="text-ring"
        value={formatCount(overview.peak_viewers)}
      >
        <span>
          Promedio: <strong>{formatCount(overview.avg_viewers)}</strong>
        </span>
      </Figure>

      <Figure
        label="Volumen de chat"
        icon={MessagesSquare}
        iconClassName="text-event-prediction"
        value={formatCount(overview.total_messages)}
      >
        <span>
          De <strong>{formatNumber(overview.unique_chatters)}</strong>{' '}
          {overview.unique_chatters === 1 ? 'persona' : 'personas'}
        </span>
        {overview.messages_per_minute !== null && (
          <span>
            Ritmo: <strong>{formatNumber(overview.messages_per_minute)}</strong> msgs/min
          </span>
        )}
      </Figure>

      <button
        type="button"
        onClick={onOpenFollowers}
        className={cn(CARD_CLASS, FIGURE_CLASS, FIGURE_BUTTON_CLASS)}
      >
        <FigureBody
          label="Nuevos seguidores"
          icon={UserPlus}
          iconClassName="text-success"
          value={formatCount(newFollowers)}
          valueClassName={newFollowers ? 'text-success' : undefined}
        >
          <span>Siguen hoy el canal</span>
          <FigureLink>Ver usuarios</FigureLink>
        </FigureBody>
      </button>
    </div>
  );
}
