import { RefreshCw, Video } from 'lucide-react';
import { useMemo } from 'react';

import type { StreamSession } from '@/api/analytics';
import { SelectField } from '@/components/select-field';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import { sessionLabel } from './helpers';

const SELECT_ID = 'analytics-session-select';
const REFRESH_LABEL = 'Actualizar datos de analíticas';

interface FilterBarProps {
  sessions: readonly StreamSession[];
  /** Directo elegido; vacío si no hay ninguno. */
  value: string;
  onChange: (streamId: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/** Barra de arriba: de qué directo se ven los datos y el botón para actualizarlos. */
export function FilterBar({ sessions, value, onChange, onRefresh, refreshing }: FilterBarProps) {
  const options = useMemo(
    () => sessions.map(session => ({ value: session.stream_id, label: sessionLabel(session) })),
    [sessions]
  );

  return (
    <div
      className={cn(
        'flex shrink-0 appear-0 flex-wrap items-center gap-3 border-b border-line bg-panel px-4 py-3',
        'phone:gap-2.5 phone:px-3 phone:py-2.5 tablet:gap-2.5 tablet:px-3.5 tablet:py-2.5 short:gap-2 short:px-3 short:py-1.5'
      )}
    >
      <div className="flex max-w-130 min-w-55 flex-[1_1_260px] flex-col gap-1 phone:max-w-none phone:min-w-0 phone:basis-full tablet:min-w-50 tablet:basis-60 short:min-w-40 short:gap-0.5">
        <Label htmlFor={SELECT_ID} className="gap-1.5 text-caption font-semibold short:text-micro">
          <Video aria-hidden="true" className="size-3 text-ring" />
          Sesión del stream
        </Label>
        <SelectField
          id={SELECT_ID}
          options={options}
          value={value}
          onValueChange={onChange}
          placeholder="Sin sesiones disponibles"
          disabled={options.length === 0}
          className="w-full"
        />
      </div>

      <div className="ml-auto flex items-end pb-0.5 phone:mt-1 phone:ml-0 phone:basis-full">
        <Tip label={REFRESH_LABEL}>
          <Button
            variant="toolbar"
            blocked={refreshing}
            aria-label={REFRESH_LABEL}
            aria-busy={refreshing}
            onClick={onRefresh}
            className="min-h-9.5 px-3.5 text-body-sm phone:min-h-11 phone:w-full phone:justify-center short:min-h-7.5 short:px-2.5 short:text-micro"
          >
            <RefreshCw aria-hidden="true" className={cn(refreshing && 'animate-spin')} />
            Actualizar
          </Button>
        </Tip>
      </div>
    </div>
  );
}
