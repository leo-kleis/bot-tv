import { FileText, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';

import { type LogLine, readLogs } from '@/api/admin';
import { LineButton } from '@/components/section';
import { SelectField } from '@/components/select-field';
import { EmptyState, ErrorState, LoadingState } from '@/components/view-states';
import { useDebouncedInput } from '@/hooks/use-debounced-input';
import { formatDay, formatNumber, formatTimeWithSeconds } from '@/lib/format';
import { cn } from '@/lib/utils';

import { Filters, SearchField } from './pieces';

const SEARCH_DELAY_MS = 350;
const REFRESH_MS = 3000;
/** Más que esto pesaría en la página: los anteriores se piden de nuevo. */
const MAX_LINES = 1000;
const LEVELS = [
  { value: 'all', label: 'Todos los niveles' },
  { value: 'warning', label: 'Avisos y errores' },
  { value: 'error', label: 'Errores' },
] as const;
type Level = (typeof LEVELS)[number]['value'];

const LEVEL_LOOK: Record<string, { name: string; tone: string }> = {
  DEBUG: { name: 'DETALLE', tone: 'text-muted-foreground' },
  INFO: { name: 'INFO', tone: 'text-success' },
  WARNING: { name: 'AVISO', tone: 'text-warning' },
  ERROR: { name: 'ERROR', tone: 'text-destructive' },
  CRITICAL: { name: 'GRAVE', tone: 'text-destructive' },
};

interface Lines {
  lines: readonly LogLine[];
  hasMore: boolean;
  days: number;
}

/** Los registros con esos filtros, que se ponen al día solos mientras `isLive`. */
function useLogs(level: Level, text: string, isLive: boolean) {
  const [state, setState] = useState<Lines | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const filter = { level: level === 'all' ? '' : level, text };
  const { level: levelParam } = filter;

  useEffect(() => {
    const controller = new AbortController();
    readLogs({ level: levelParam, text }, controller.signal)
      .then(answer => {
        setError(null);
        setState({ lines: answer.entries, hasMore: answer.has_more, days: answer.days });
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No se pudo leer.');
        }
      });
    return () => controller.abort();
  }, [levelParam, text, attempt]);

  const newest = state ? (state.lines[0]?.id ?? 0) : null;
  useEffect(() => {
    if (!isLive || newest === null) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      // Con la pestaña oculta nadie los está leyendo.
      if (document.hidden) return;
      readLogs({ level: levelParam, text, after: newest }, controller.signal)
        .then(({ entries }) => {
          if (entries.length === 0) return;
          setState(
            current =>
              current && { ...current, lines: [...entries, ...current.lines].slice(0, MAX_LINES) }
          );
        })
        // Un corte no borra lo que se estaba leyendo: se prueba de nuevo en la próxima vuelta.
        .catch(() => undefined);
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [isLive, newest, levelParam, text]);

  async function loadMore(): Promise<void> {
    const oldest = state?.lines.at(-1);
    if (!oldest || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const answer = await readLogs({ ...filter, before: oldest.id });
      setState(
        current =>
          current && {
            ...current,
            lines: [...current.lines, ...answer.entries],
            hasMore: answer.has_more,
          }
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo leer.');
    } finally {
      setIsLoadingMore(false);
    }
  }

  return { state, error, isLoadingMore, loadMore, retry: () => setAttempt(n => n + 1) };
}

function Line({ line }: { line: LogLine }) {
  const look = LEVEL_LOOK[line.level] ?? { name: line.level, tone: 'text-soft-foreground' };
  return (
    <li className="flex gap-3 py-0.5 phone:flex-wrap phone:gap-x-2 phone:gap-y-0 phone:py-1.5">
      <time dateTime={line.at} className="shrink-0 text-muted-foreground tabular-nums">
        {formatDay(line.at).slice(0, 5)} {formatTimeWithSeconds(line.at)}
      </time>
      <span className={cn('w-14 shrink-0 font-semibold phone:w-auto', look.tone)}>{look.name}</span>
      <span className="w-36 shrink-0 wrap-anywhere text-highlight phone:w-auto tablet:w-24 short:w-24">
        {line.module}
      </span>
      <span className="min-w-0 wrap-anywhere whitespace-pre-wrap text-soft-foreground phone:w-full">
        {line.text}
      </span>
    </li>
  );
}

/** Lo que el servidor escribe en su terminal, sin claves. */
export function LogsSection() {
  const [level, setLevel] = useState<Level>('all');
  const search = useDebouncedInput(SEARCH_DELAY_MS);
  const [isLive, setIsLive] = useState(true);
  const { state, error, isLoadingMore, loadMore, retry } = useLogs(
    level,
    search.applied.trim(),
    isLive
  );
  const lines = state?.lines ?? [];

  return (
    <>
      <h2 className="sr-only">Registros</h2>
      <Filters>
        <SearchField
          label="Buscar en los registros"
          placeholder="Módulo o texto"
          value={search.input}
          onChange={search.setInput}
        />
        <SelectField
          className="w-44 phone:w-full"
          label="Nivel"
          value={level}
          onValueChange={setLevel}
          options={LEVELS}
        />
        <LineButton variant="secondary" onClick={() => setIsLive(live => !live)}>
          {isLive ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {isLive ? 'Pausar' : 'Seguir'}
        </LineButton>
      </Filters>
      {error && <ErrorState message={error} onRetry={retry} className="mb-4" />}
      {!state && !error && <LoadingState>Cargando los registros...</LoadingState>}
      {state && lines.length === 0 && (
        <EmptyState icon={FileText}>Nada coincide con los filtros.</EmptyState>
      )}
      {lines.length > 0 && (
        <ul
          aria-label="Registros, del más nuevo al más antiguo"
          className="rounded-lg border border-line-soft bg-background/60 p-3 font-mono text-caption leading-relaxed"
        >
          {lines.map(line => (
            <Line key={line.id} line={line} />
          ))}
        </ul>
      )}
      {state && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption text-muted-foreground">
            Se guardan {formatNumber(state.days)} días. Las claves salen ocultas.
          </p>
          {state.hasMore && (
            <LineButton variant="secondary" blocked={isLoadingMore} onClick={() => void loadMore()}>
              {isLoadingMore ? 'Cargando...' : 'Ver anteriores'}
            </LineButton>
          )}
        </div>
      )}
    </>
  );
}
