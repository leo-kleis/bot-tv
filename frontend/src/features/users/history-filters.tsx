import { Search, X } from 'lucide-react';

import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import type { UserHistory } from './use-history';

const DATE_INPUT = 'h-8 min-w-0 flex-1 rounded-lg px-2 text-caption short:h-7';

export function HistoryFilters({ history }: { history: UserHistory }) {
  const { search, since, until, hasFilters } = history;

  return (
    <form
      role="search"
      className="flex shrink-0 flex-col gap-2 border-b border-line-soft bg-panel px-3.5 py-2.5 short:gap-1.5 short:px-2.5 short:py-1.5"
      onSubmit={event => {
        event.preventDefault();
        search.apply();
      }}
    >
      <div className="relative min-w-0">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          className="h-9 rounded-lg pr-3 pl-9 text-body-sm short:h-8"
          placeholder="Buscar en mensajes..."
          aria-label="Buscar en mensajes"
          value={search.input}
          onChange={event => search.setInput(event.target.value)}
        />
      </div>
      {/* Con varios campos el navegador solo envía con Enter si hay un botón de envío. */}
      <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-1.5">
        <Tip label="Desde">
          <Input
            type="date"
            className={DATE_INPUT}
            aria-label="Fecha desde"
            value={since}
            max={until || undefined}
            onChange={event => history.setSince(event.target.value)}
          />
        </Tip>
        <span aria-hidden="true" className="shrink-0 text-micro text-muted-foreground">
          —
        </span>
        <Tip label="Hasta">
          <Input
            type="date"
            className={DATE_INPUT}
            aria-label="Fecha hasta"
            value={until}
            min={since || undefined}
            onChange={event => history.setUntil(event.target.value)}
          />
        </Tip>
        {hasFilters && (
          <Button type="button" variant="toolbar" size="xs" onClick={history.clearFilters}>
            <X aria-hidden="true" />
            Limpiar
          </Button>
        )}
      </div>
    </form>
  );
}
