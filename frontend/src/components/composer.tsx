import { ArrowUp } from 'lucide-react';
import type { ReactNode } from 'react';

import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/** El contador solo aparece cuando el límite está cerca. */
const COUNTER_VISIBLE_LEFT = 100;
const COUNTER_WARNING_LEFT = 30;

function LengthCounter({ length, max }: { length: number; max: number }) {
  const left = max - length;
  if (left > COUNTER_VISIBLE_LEFT) return null;
  return (
    <>
      <span
        className={cn(
          'text-micro whitespace-nowrap text-muted-foreground tabular-nums',
          left <= COUNTER_WARNING_LEFT && 'font-semibold text-warning',
          left <= 0 && 'text-destructive'
        )}
      >
        {length}/{max}
      </span>
      <span role="status" className="sr-only">
        {left <= 0 && 'Llegaste al máximo de caracteres'}
      </span>
    </>
  );
}

/** Hasta cuántas líneas crece el campo antes de desplazarse. */
const MAX_HEIGHT = {
  3: 'max-h-[calc(3*1.45em+12px)]',
  // Con el teléfono acostado taparía lo que se está leyendo.
  6: 'max-h-[calc(6*1.45em+12px)] short:max-h-21',
} as const;

interface ComposerProps {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
  /** Nombre del campo. */
  label: string;
  placeholder: string;
  sendLabel: string;
  /** Enviando: el campo espera y el botón muestra el avance. */
  busy: boolean;
  /** Se puede enviar ahora. */
  canSend: boolean;
  /** Permite saltos de línea con Mayús+Enter; Enter siempre envía. */
  multiline?: boolean;
  maxRows?: keyof typeof MAX_HEIGHT;
  /** Cerca de este límite aparece cuánto queda, sobre el botón de enviar. */
  maxLength?: number;
  /** El círculo de antes del texto: un `ComposerSlot`. */
  leading: ReactNode;
}

/** Barra para escribir y enviar, fija al pie de una vista. La usan los dos chats y el agente. */
export function Composer({
  value,
  onValueChange,
  onSubmit,
  label,
  placeholder,
  sendLabel,
  busy,
  canSend,
  multiline = false,
  maxRows = 3,
  maxLength,
  leading,
}: ComposerProps) {
  function submit(): void {
    if (canSend && !busy) onSubmit();
  }

  return (
    <div className="shrink-0 border-t border-line-soft bg-panel px-3 py-2 phone:px-2.5 phone:py-1.5 short:px-2.5 short:py-1.5">
      <form
        className={cn(
          'flex min-w-0 items-end gap-2 rounded-xl border bg-secondary px-1.5 py-1.25 transition-[border-color,box-shadow] focus-within:border-ring focus-within:shadow-focus has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:-outline-offset-1 has-[textarea:focus-visible]:outline-ring phone:px-1 phone:py-0.75',
          busy && 'opacity-65'
        )}
        onSubmit={event => {
          event.preventDefault();
          submit();
        }}
      >
        {leading}
        <Textarea
          rows={1}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={label}
          // No `disabled`: perdería el foco con cada envío y cerraría el teclado del teléfono.
          readOnly={busy}
          // La caja completa dibuja el foco: un segundo borde dentro se vería doble.
          className={cn(
            'min-h-9 min-w-0 flex-1 resize-none self-center overflow-x-hidden rounded-sm border-0 bg-transparent px-1 py-1.5 text-[14.5px] leading-[1.45] shadow-none placeholder:truncate focus:bg-transparent focus-visible:outline-none',
            MAX_HEIGHT[maxRows]
          )}
          onChange={event => {
            const text = event.target.value;
            onValueChange(multiline ? text : text.replace(/[\r\n]+/g, ' '));
          }}
          onKeyDown={event => {
            // Durante la composición (acentos, otros alfabetos) Enter solo confirma el carácter.
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            if (multiline && event.shiftKey) return;
            event.preventDefault();
            submit();
          }}
        />
        <div className="flex w-11.5 shrink-0 flex-col items-center gap-0.75">
          {maxLength !== undefined && <LengthCounter length={value.length} max={maxLength} />}
          <Tip label={sendLabel}>
            <Button
              type="submit"
              size="icon"
              aria-label={sendLabel}
              blocked={!canSend || busy}
              // Tocar el botón no le quita el foco al texto.
              onMouseDown={event => event.preventDefault()}
              className="rounded-full aria-disabled:border-border aria-disabled:bg-accent aria-disabled:bg-none aria-disabled:text-muted-foreground phone:size-11"
            >
              {busy ? <Spinner aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
            </Button>
          </Tip>
        </div>
      </form>
    </div>
  );
}
