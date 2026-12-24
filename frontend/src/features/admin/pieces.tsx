import { CircleCheck, CircleDashed, CircleX, Search } from 'lucide-react';
import type { ReactNode } from 'react';

import type { ActivityRow, AdminAccount } from '@/api/admin';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export const HEAD = 'px-3 py-2.5 text-caption font-semibold text-muted-foreground';
export const CELL = 'px-3 py-2.5 text-body-sm align-top whitespace-normal';

const OUTCOMES = {
  done: { label: 'Hecho', icon: CircleCheck, tone: 'text-success' },
  refused: { label: 'Rechazado', icon: CircleX, tone: 'text-destructive' },
  failed: { label: 'Falló', icon: CircleX, tone: 'text-destructive' },
  started: { label: 'Sin terminar', icon: CircleDashed, tone: 'text-warning' },
} as const;

/** Cómo terminó una acción. */
export function Outcome({ outcome }: { outcome: ActivityRow['outcome'] }) {
  const { label, icon: Icon, tone } = OUTCOMES[outcome];
  return (
    <span className={cn('inline-flex items-center gap-1.5', tone)}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {label}
    </span>
  );
}

export function AccountState({ account }: { account: AdminAccount }) {
  if (!account.is_active) return <span className="text-warning">Suspendida</span>;
  if (!account.is_email_verified) {
    return <span className="text-muted-foreground">Falta confirmar el correo</span>;
  }
  return <span className="text-success">Activa</span>;
}

/** Datos en dos columnas: qué es y cuánto vale. */
export function Facts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-4 gap-y-3 text-body-sm">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Los filtros de una sección, con la búsqueda primero. */
export function Filters({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2.5 phone:grid phone:grid-cols-2 phone:gap-2 phone:[&>:first-child]:col-span-2">
      {children}
    </div>
  );
}

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative min-w-52 flex-1">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        className="pl-9"
        value={value}
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}
