import { FunnelX } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { SelectField } from '@/components/select-field';
import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import {
  FOLLOW_OPTIONS,
  HISTORY_OPTIONS,
  ROLE_OPTIONS,
  todayString,
  withFollowState,
  withRangeDate,
  type RangeEnd,
  type RangeKind,
} from './community-filters';
import type { UsersList } from './use-users-list';

const DATE_INPUT =
  'flex-[1_1_128px] @max-[720px]:px-2.5 @max-[720px]:text-body-sm short:h-8 short:px-2 short:text-caption';

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

interface DateRangeFieldProps {
  label: string;
  fromLabel: string;
  toLabel: string;
  kind: RangeKind;
  list: UsersList;
  disabled: boolean;
}

/** Dos fechas que se limitan entre sí: "desde" no pasa de "hasta" ni al revés. */
function DateRangeField({ label, fromLabel, toLabel, kind, list, disabled }: DateRangeFieldProps) {
  const labelId = useId();
  const range = list.filters[kind];

  function change(end: RangeEnd, value: string): void {
    list.setFilters(previous => withRangeDate(previous, kind, end, value, todayString()));
  }

  return (
    <div role="group" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="text-label text-muted-foreground">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          type="date"
          className={DATE_INPUT}
          aria-label={fromLabel}
          value={range.after}
          max={range.before || undefined}
          disabled={disabled}
          onChange={event => change('after', event.target.value)}
        />
        <span
          aria-hidden="true"
          className="text-caption text-muted-foreground @max-[720px]:text-micro"
        >
          a
        </span>
        <Input
          type="date"
          className={DATE_INPUT}
          aria-label={toLabel}
          value={range.before}
          min={range.after || undefined}
          disabled={disabled}
          onChange={event => change('before', event.target.value)}
        />
      </div>
    </div>
  );
}

/** Filtros de la lista. Enter aplica el nombre al instante en vez de esperar el segundo. */
export function FilterBar({ list }: { list: UsersList }) {
  const baseId = useId();
  const { name, filters } = list;
  const state = filters.isFollower;

  return (
    <form
      role="search"
      aria-label="Filtros de usuarios"
      className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(310px,1.8fr)_minmax(310px,1.8fr)_auto] items-end gap-4 rounded-lg border border-line-soft bg-secondary p-4 @max-[1600px]:grid-cols-3 @max-[1000px]:grid-cols-2 @max-[720px]:flex @max-[720px]:flex-col @max-[720px]:items-stretch @max-[720px]:gap-3 @max-[720px]:p-3 short:gap-2 short:px-3 short:py-2 [&>*]:min-w-0"
      onSubmit={event => {
        event.preventDefault();
        name.apply();
      }}
    >
      <Field label="Nombre o apodo" htmlFor={`${baseId}-name`}>
        <Input
          id={`${baseId}-name`}
          placeholder="Buscar usuario..."
          value={name.input}
          onChange={event => name.setInput(event.target.value)}
        />
      </Field>
      <Field label="Estado de seguimiento" htmlFor={`${baseId}-follow`}>
        <SelectField
          id={`${baseId}-follow`}
          options={FOLLOW_OPTIONS}
          value={state}
          onValueChange={value => list.setFilters(previous => withFollowState(previous, value))}
        />
      </Field>
      <Field label="Rol" htmlFor={`${baseId}-role`}>
        <SelectField
          id={`${baseId}-role`}
          options={ROLE_OPTIONS}
          value={filters.role}
          onValueChange={role => list.setFilters(previous => ({ ...previous, role }))}
        />
      </Field>
      <Field label="Historial de chat" htmlFor={`${baseId}-history`}>
        <SelectField
          id={`${baseId}-history`}
          options={HISTORY_OPTIONS}
          value={filters.hasHistory}
          onValueChange={hasHistory => list.setFilters(previous => ({ ...previous, hasHistory }))}
        />
      </Field>
      <DateRangeField
        label="Seguidor desde"
        fromLabel="Seguidor desde"
        toLabel="Seguidor hasta"
        kind="followed"
        list={list}
        disabled={state === 'not_follower' || state === 'unfollower'}
      />
      <DateRangeField
        label="Dejó de seguir"
        fromLabel="Dejó de seguir desde"
        toLabel="Dejó de seguir hasta"
        kind="unfollowed"
        list={list}
        disabled={state === 'follower' || state === 'not_follower'}
      />
      {/* Con varios campos el navegador solo envía con Enter si hay un botón de envío. */}
      <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      <div className="flex min-w-0 flex-col @max-[720px]:self-stretch">
        <Tip label="Limpiar filtros">
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            aria-label="Limpiar filtros"
            onClick={list.clear}
          >
            <FunnelX aria-hidden="true" />
            Limpiar
          </Button>
        </Tip>
      </div>
    </form>
  );
}
