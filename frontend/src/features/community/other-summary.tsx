import { ChartColumn } from 'lucide-react';

import type { CommunityTotals } from '@/api/users';
import { formatNumber } from '@/lib/format';

import { Section } from './section';
import { Stat, STATS_CLASS } from './stat';

/** Cuánta gente tiene un canal ajeno, y de dónde sale cada cifra. */
export function OtherSummary({ totals }: { totals: CommunityTotals | undefined }) {
  return (
    // El propio va en su columna: aquí la sección tampoco lleva la línea del pie.
    <div>
      <Section icon={ChartColumn} title="Resumen">
        <div className={STATS_CLASS}>
          <Stat value={totals && formatNumber(totals.followers)} label="Seguidores" />
          <Stat value={totals && formatNumber(totals.writers)} label="Escribieron" />
          <Stat value={totals && formatNumber(totals.messages)} label="Mensajes" />
        </div>
        <p className="text-caption text-muted-foreground">
          Mensajes y roles: solo de sus directos mientras lo tuviste abierto.
          {totals && !totals.are_followers_complete && (
            <>
              {' '}
              En la lista están sus {formatNumber(totals.followers_read)} seguidores más recientes.
            </>
          )}
        </p>
      </Section>
    </div>
  );
}
