import { useLayoutEffect, useRef } from 'react';

import { Spinner } from '@/components/ui/spinner';
import { formatShortDateTime } from '@/lib/format';

import type { HistoryMessage } from './history-messages';

/** Cuánto antes de llegar arriba se piden los mensajes más antiguos. */
const LOAD_MORE_THRESHOLD_PX = 80;

interface HistoryListProps {
  messages: readonly HistoryMessage[];
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}

function TopNotice({
  hasMore,
  isLoadingMore,
}: Pick<HistoryListProps, 'hasMore' | 'isLoadingMore'>) {
  if (isLoadingMore) {
    return (
      <p
        role="status"
        className="flex shrink-0 flex-wrap items-center justify-center gap-2 p-2.5 text-caption text-muted-foreground short:px-2 short:py-1.5"
      >
        <Spinner role="presentation" aria-hidden="true" className="size-3.5 text-ring" />
        Cargando anteriores...
      </p>
    );
  }
  return (
    <p className="shrink-0 p-2.5 text-center text-micro text-muted-foreground short:px-2 short:py-1.5">
      {hasMore ? 'Sube para cargar más' : 'Inicio del historial'}
    </p>
  );
}

/**
 * Mensajes de más antiguo a más nuevo, empezando abajo. Al subir se piden los anteriores sin que
 * se mueva lo que se estaba leyendo.
 */
export function HistoryList({ messages, hasMore, isLoadingMore, onLoadMore }: HistoryListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // Alto del contenido antes de pedir los anteriores, para saber cuánto crecieron arriba.
  const heightBeforeLoad = useRef<number | null>(null);

  // Empieza abajo. Al cambiar de pestaña el panel nuevo espera oculto a que termine de salir el
  // anterior, y un panel oculto no tiene alto: se fija abajo la primera vez que lo tiene.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    function pinToBottom(): void {
      if (!scroller || scroller.clientHeight === 0) return;
      scroller.scrollTop = scroller.scrollHeight;
      observer.disconnect();
    }
    const observer = new ResizeObserver(pinToBottom);
    observer.observe(scroller);
    pinToBottom();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const before = heightBeforeLoad.current;
    if (!scroller || before === null) return;
    heightBeforeLoad.current = null;
    scroller.scrollTop += scroller.scrollHeight - before;
  }, [messages.length]);

  function handleScroll(): void {
    const scroller = scrollRef.current;
    if (!scroller || !hasMore || isLoadingMore) return;
    if (scroller.scrollTop >= LOAD_MORE_THRESHOLD_PX) return;
    heightBeforeLoad.current = scroller.scrollHeight;
    onLoadMore();
  }

  return (
    <div
      ref={scrollRef}
      role="region"
      aria-label="Mensajes"
      tabIndex={0}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]"
      onScroll={handleScroll}
    >
      <TopNotice hasMore={hasMore} isLoadingMore={isLoadingMore} />
      <ul className="min-w-0 flex-1 py-2">
        {/* Sin `content-visibility`: con altos estimados, lo que se lee salta al cargar los anteriores. */}
        {messages.map(message => (
          <li
            key={message.key}
            className="flex min-w-0 flex-wrap gap-x-2.5 px-3.5 py-1.25 hover:bg-secondary short:gap-x-2 short:px-2.5 short:py-0.75"
          >
            <time
              dateTime={message.timestamp}
              className="min-w-22.5 shrink-0 pt-px text-micro whitespace-nowrap text-muted-foreground tabular-nums"
            >
              {formatShortDateTime(message.timestamp)}
            </time>
            <span className="min-w-0 flex-1 text-[13.5px] leading-snug wrap-anywhere text-foreground short:text-body-sm">
              {message.message}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
