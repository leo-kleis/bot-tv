import type { OtherOverview } from '@/api/analytics';
import { formatTime } from '@/lib/format';

import { formatMinutes } from './helpers';

function describeSpan({ is_live, seen_from, seen_until, missing_minutes }: OtherOverview): string {
  if (seen_from === null) return 'No se registraron los espectadores de este directo.';
  const from = formatTime(seen_from);
  const span = is_live ? `desde las ${from}` : `de ${from} a ${formatTime(seen_until)}`;
  const missing =
    missing_minutes > 0 ? `, con ${formatMinutes(missing_minutes)} del directo sin datos` : '';
  return `Registrado ${span}${missing}.`;
}

/** Cuánto de un directo ajeno se alcanzó a ver: las cifras cuentan solo eso. */
export function Coverage({ overview }: { overview: OtherOverview }) {
  return (
    <p className="text-caption text-muted-foreground">
      {describeSpan(overview)}
      {overview.cleared_at !== null &&
        ` El chat se limpió en Twitch a las ${formatTime(overview.cleared_at)}: lo anterior ya no está.`}
    </p>
  );
}
