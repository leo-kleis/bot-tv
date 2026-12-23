import { metricUnit } from './events-model';
import type { EventSegment, TimelineItem } from './events-model';
import { formatCount } from './helpers';

const ITEM_CLASS =
  'flex min-w-0 flex-wrap items-start gap-2.5 rounded-sm border border-line-soft bg-secondary px-2.5 py-2 select-text short:px-2 short:py-1.5';
const NAME_CLASS = 'text-body-sm font-semibold wrap-anywhere';
const NOTE_CLASS = 'text-micro text-muted-foreground wrap-anywhere';
const TIME_CLASS = 'text-micro whitespace-nowrap text-highlight tabular-nums';

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="mt-1.25 size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}

/** Los eventos uno por uno, en el orden en que ocurrieron. */
export function TimelineList({ items }: { items: readonly TimelineItem[] }) {
  if (items.length === 0) {
    return (
      <p className="p-3 text-center text-micro text-muted-foreground">
        Sin marcas temporales registradas para esta sesión
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map(item => {
        const note = [item.user, item.detail].filter(Boolean).join(' · ');
        return (
          <li key={item.id} className={ITEM_CLASS}>
            <Dot color={item.color} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={NAME_CLASS}>{item.label}</span>
              {note && <span className={NOTE_CLASS}>{note}</span>}
            </div>
            {item.momentText && (
              <time
                dateTime={item.timestamp}
                className={`ml-auto shrink-0 text-right ${TIME_CLASS}`}
              >
                {item.momentText}
              </time>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Cuántos hubo de cada tipo, con quiénes y el último momento. */
export function SegmentList({ segments }: { segments: readonly EventSegment[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {segments.map(segment => (
        <li key={segment.key} className={ITEM_CLASS}>
          <Dot color={segment.color} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={NAME_CLASS}>{segment.label}</span>
            {segment.recentUsers.length > 0 && (
              <span className={NOTE_CLASS}>{segment.recentUsers.join(', ')}</span>
            )}
            {segment.lastMoment && <span className={TIME_CLASS}>Último: {segment.lastMoment}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
            <span className="font-semibold text-highlight tabular-nums">{segment.count}</span>
            {segment.metricTotal > 0 && (
              <span className="wrap-anywhere">
                {formatCount(segment.metricTotal)} {metricUnit(segment.eventType)}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
