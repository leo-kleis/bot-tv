import {
  ChevronRight,
  Clock,
  MessagesSquare,
  RadioTower,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { AnalyticsOverview, StreamSession } from '@/api/analytics';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

import { formatCount, formatDuration } from './helpers';
import { CARD_CLASS, FIGURES_GRID_CLASS } from './layout';

export const FIGURE_CLASS =
  'flex flex-col gap-2 px-3.5 py-3 transition-colors hover:border-line hover:bg-accent @max-[561px]/view:px-3 @max-[561px]/view:py-2.5 short:gap-0.5 short:px-2 short:py-1.5';
const VALUE_CLASS =
  'truncate text-[22px] leading-[1.2] font-extrabold tabular-nums @max-[561px]/view:text-lg short:text-[15px]';

/** Una cifra que se toca para ver su detalle. */
export const FIGURE_BUTTON_CLASS =
  'w-full text-left not-disabled:hover:border-ring disabled:cursor-default disabled:opacity-80';

interface FigureProps {
  label: string;
  icon: LucideIcon;
  /** Color del icono: una clase `text-*` del tema. */
  iconClassName: string;
  value: string;
  /** `text-*` del valor: verde si sube, rojo si baja. */
  valueClassName?: string;
  children: ReactNode;
  className?: string;
}

/** Contenido de una cifra: la etiqueta con su icono, el valor y su detalle. */
export function FigureBody({
  label,
  icon: Icon,
  iconClassName,
  value,
  valueClassName,
  children,
}: Omit<FigureProps, 'className'>) {
  return (
    <>
      <span className="flex items-center justify-between gap-2 short:gap-1">
        <span className="text-caption leading-tight font-semibold text-muted-foreground">
          {label}
        </span>
        <span className="flex size-6.5 shrink-0 items-center justify-center short:size-5">
          <Icon aria-hidden="true" className={cn('size-4 short:size-3', iconClassName)} />
        </span>
      </span>
      <span className="flex flex-col gap-1">
        <span className={cn(VALUE_CLASS, valueClassName)}>{value}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-micro text-muted-foreground [&_strong]:text-foreground">
          {children}
        </span>
      </span>
    </>
  );
}

/** Al pie de una cifra que se toca: lo que abre. */
export function FigureLink({ children }: { children: ReactNode }) {
  return (
    <span className="ml-auto inline-flex items-center gap-1 font-semibold text-highlight">
      {children} <ChevronRight aria-hidden="true" className="size-3" />
    </span>
  );
}

export function Figure({ className, ...props }: FigureProps) {
  return (
    <div className={cn(CARD_CLASS, FIGURE_CLASS, className)}>
      <FigureBody {...props} />
    </div>
  );
}

interface FiguresProps {
  overview: AnalyticsOverview;
  session: StreamSession | undefined;
  /** Abre el panel con los movimientos de seguidores; sin directo elegido no hay nada que abrir. */
  onOpenFollowers: (() => void) | null;
  className?: string;
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${formatCount(value)}`;
}

/** Las cinco cifras del directo elegido. */
export function Figures({ overview, session, onOpenFollowers, className }: FiguresProps) {
  const isLive = overview.is_live;
  const net = overview.net_followers;
  const peak = overview.peak_viewers ?? session?.peak_viewers ?? null;

  return (
    <div className={cn(FIGURES_GRID_CLASS, className)}>
      <Figure
        label="Estado y duración"
        icon={isLive ? RadioTower : Clock}
        iconClassName="text-muted-foreground"
        value={isLive ? 'En vivo' : 'Finalizado'}
        valueClassName={isLive ? 'text-success' : undefined}
        className={isLive ? 'border-success/35' : undefined}
      >
        <span>Duración: {formatDuration(overview.duration_seconds)}</span>
      </Figure>

      <Figure
        label="Pico de espectadores"
        icon={Users}
        iconClassName="text-ring"
        value={formatCount(peak)}
      >
        {overview.avg_viewers != null ? (
          <span>
            Promedio: <strong>{formatCount(overview.avg_viewers)}</strong>
          </span>
        ) : (
          <span>Espectadores máximos en simultáneo</span>
        )}
      </Figure>

      <Figure
        label="Volumen de chat"
        icon={MessagesSquare}
        iconClassName="text-event-prediction"
        value={formatCount(overview.total_messages)}
      >
        <span>
          Ritmo: <strong>{formatNumber(overview.messages_per_minute)}</strong> msgs/min
        </span>
      </Figure>

      <Figure
        label="Eventos del directo"
        icon={Zap}
        iconClassName="text-warning"
        value={formatCount(overview.total_events)}
      >
        <span>{overview.events_detail || 'Subs, bits, raids y canjes'}</span>
      </Figure>

      <button
        type="button"
        disabled={!onOpenFollowers}
        onClick={onOpenFollowers ?? undefined}
        className={cn(CARD_CLASS, FIGURE_CLASS, FIGURE_BUTTON_CLASS)}
      >
        <FigureBody
          label="Balance de seguidores"
          icon={UserPlus}
          iconClassName={net < 0 ? 'text-destructive' : 'text-success'}
          value={signed(net)}
          valueClassName={net > 0 ? 'text-success' : net < 0 ? 'text-destructive' : undefined}
        >
          <span>
            +{formatCount(overview.new_followers)} nuevos / -{formatCount(overview.lost_followers)}{' '}
            perdidos
          </span>
          {onOpenFollowers && <FigureLink>Ver usuarios</FigureLink>}
        </FigureBody>
      </button>
    </div>
  );
}
