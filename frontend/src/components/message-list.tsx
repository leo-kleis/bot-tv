import { ArrowDown } from 'lucide-react';
import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useState,
} from 'react';

import { Button } from '@/components/ui/button';
import { useFollowEnd } from '@/hooks/use-follow-end';

/** Las posiciones llevan decimales: menos de esto no es texto por leer. */
const EDGE_TOLERANCE_PX = 1;

/** Le queda texto por leer hacia ese lado, porque es más alto que la lista. */
function continues(row: HTMLElement, list: HTMLElement, side: 'above' | 'below'): boolean {
  const rowBox = row.getBoundingClientRect();
  const listBox = list.getBoundingClientRect();
  if (rowBox.height <= listBox.height) return false;
  return side === 'above'
    ? rowBox.top < listBox.top - EDGE_TOLERANCE_PX
    : rowBox.bottom > listBox.bottom + EDGE_TOLERANCE_PX;
}

/**
 * Con el foco en un mensaje, las flechas recorren los demás: la lista es una sola parada de Tab. Si
 * el mensaje es más alto que la lista, primero lo desplazan hasta su borde, como en cualquier texto.
 */
function moveBetweenRows(event: KeyboardEvent<HTMLDivElement>): void {
  const list = event.currentTarget;
  const rows = [...list.querySelectorAll<HTMLElement>('[data-slot=message]')];
  const index = rows.findIndex(row => row === document.activeElement);
  const row = rows[index];
  if (!row) return;
  let target: HTMLElement | undefined;
  // Por dónde se entra a uno que no cabe: bajando, por su comienzo; subiendo, por su final.
  let block: ScrollLogicalPosition;
  switch (event.key) {
    case 'ArrowUp':
      if (continues(row, list, 'above')) return;
      target = rows[index - 1];
      block = 'end';
      break;
    case 'ArrowDown':
      if (continues(row, list, 'below')) return;
      target = rows[index + 1];
      block = 'start';
      break;
    case 'Home':
      target = rows[0];
      block = 'start';
      break;
    case 'End':
      target = rows.at(-1);
      block = 'end';
      break;
    default:
      return;
  }
  event.preventDefault();
  if (!target) return;
  const isTall = target.offsetHeight > list.clientHeight;
  target.focus({ preventScroll: isTall });
  if (isTall) target.scrollIntoView({ block });
}

export interface MessageListHandle {
  focus: () => void;
  /** Vuelve a lo último, aunque se esté leyendo más arriba. */
  goToEnd: () => void;
}

interface MessageListProps<T> {
  ref?: Ref<MessageListHandle>;
  /** Nombre de la lista para lectores de pantalla. */
  label: string;
  /** De la más antigua a la más nueva. */
  items: readonly T[];
  /** Dibuja una. Lo que llega después se anuncia si es una fila nueva, no si cambia su texto. */
  renderRow: (item: T, place: { previous: T | undefined; isTabStop: boolean }) => ReactNode;
  /** Falso en las filas por las que no pasa el foco. */
  canFocus: (item: T) => boolean;
  /** Tab llega a la lista mientras está vacía. */
  isFocusable?: boolean;
  /** Antes de la primera fila. */
  intro?: ReactNode;
  /** Mientras no hay ninguna: un `EmptyState`. */
  empty: ReactNode;
  /** Lo que se abre sobre los mensajes. */
  children?: ReactNode;
}

/** Mensajes con el último a la vista, salvo que la persona haya subido a leer. */
export function MessageList<T extends { uid: string }>({
  ref,
  label,
  items,
  renderRow,
  canFocus,
  isFocusable = false,
  intro,
  empty,
  children,
}: MessageListProps<T>) {
  const { scrollRef, onScroll, isAtEnd, goToEnd } = useFollowEnd(items.at(-1));
  useImperativeHandle(ref, () => ({ focus: () => scrollRef.current?.focus(), goToEnd }));

  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const reachable = items.filter(canFocus);
  const tabStop = reachable.some(item => item.uid === focusedUid)
    ? focusedUid
    : reachable.at(-1)?.uid;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        role="log"
        aria-label={label}
        aria-relevant="additions"
        // Con mensajes se entra por uno de ellos: dos paradas de Tab serían para lo mismo.
        tabIndex={isFocusable && reachable.length === 0 ? 0 : -1}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto text-reading focus-visible:-outline-offset-2"
        onScroll={onScroll}
        onKeyDown={moveBetweenRows}
        onFocus={event => {
          const row = event.target.closest<HTMLElement>('[data-slot=message]');
          if (row?.dataset.uid) setFocusedUid(row.dataset.uid);
        }}
      >
        <div className="min-h-full py-3 has-[>[data-slot=empty]]:h-full short:py-1.5">
          {intro}
          {items.length === 0 && empty}
          {items.map((item, index) => (
            <Fragment key={item.uid}>
              {renderRow(item, { previous: items[index - 1], isTabStop: item.uid === tabStop })}
            </Fragment>
          ))}
        </div>
      </div>

      {!isAtEnd && items.length > 0 && (
        <Button
          size="sm"
          className="absolute bottom-4 left-1/2 min-h-9 -translate-x-1/2 rounded-sm px-4 phone:touch-area short:touch-area"
          onClick={() => {
            goToEnd();
            // El botón desaparece: el foco pasa a los mensajes.
            scrollRef.current?.focus({ preventScroll: true });
          }}
        >
          <ArrowDown aria-hidden="true" />
          Mensajes nuevos
        </Button>
      )}
      {children}
    </div>
  );
}
