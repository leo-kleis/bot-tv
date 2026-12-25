import { Video } from 'lucide-react';
import { useMemo } from 'react';

import type { StreamSession } from '@/api/analytics';
import { SelectField } from '@/components/select-field';
import { Label } from '@/components/ui/label';

import { sessionLabel } from './helpers';

const SELECT_ID = 'analytics-session-select';

interface StreamBarProps {
  sessions: readonly StreamSession[];
  /** Directo elegido; vacío si no hay ninguno. */
  value: string;
  onChange: (streamId: string) => void;
}

/** De qué directo se ven los datos. */
export function StreamBar({ sessions, value, onChange }: StreamBarProps) {
  const options = useMemo(
    () => sessions.map(session => ({ value: session.stream_id, label: sessionLabel(session) })),
    [sessions]
  );

  return (
    <div className="flex shrink-0 appear-0 items-center gap-3 border-b border-line bg-panel px-4 py-2.5 phone:gap-2.5 phone:px-3 phone:py-2 short:px-3 short:py-1">
      <Label htmlFor={SELECT_ID} className="shrink-0 gap-1.5 text-caption font-semibold">
        <Video aria-hidden="true" className="size-3.5 text-ring" />
        <span className="phone:sr-only">Sesión del stream</span>
      </Label>
      <div className="max-w-130 min-w-0 flex-1 phone:max-w-none">
        <SelectField
          id={SELECT_ID}
          options={options}
          value={value}
          onValueChange={onChange}
          placeholder="Sin sesiones disponibles"
          disabled={options.length === 0}
          className="w-full short:data-[size=default]:h-9"
        />
      </div>
    </div>
  );
}
