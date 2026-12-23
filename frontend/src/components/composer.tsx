import { ArrowUp } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

import { Tip } from '@/components/tip';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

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
  maxLength?: number;
  inputRef?: Ref<HTMLTextAreaElement>;
  /** Antes del texto, en la misma fila. */
  leading?: ReactNode;
  /** Sobre el botón de enviar. */
  counter?: ReactNode;
  /** Fila bajo el texto. */
  toolbar?: ReactNode;
}

/** Barra para escribir y enviar, fija al pie de una vista. La usan Chat y Agente. */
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
  maxLength,
  inputRef,
  leading,
  counter,
  toolbar,
}: ComposerProps) {
  const isRow = !toolbar;

  function submit(): void {
    if (canSend && !busy) onSubmit();
  }

  return (
    <div
      className={cn(
        'shrink-0 border-t border-line-soft bg-panel',
        isRow
          ? 'px-3 py-2 phone:px-2.5 phone:py-1.5 short:px-2.5 short:py-1.5'
          : 'px-4 py-3 phone:px-2.5 phone:py-2 short:px-2.5 short:py-1.5'
      )}
    >
      <form
        className={cn(
          'flex flex-col gap-2 rounded-xl border bg-secondary transition-[border-color,box-shadow] focus-within:border-ring focus-within:shadow-focus has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:-outline-offset-1 has-[textarea:focus-visible]:outline-ring',
          isRow
            ? 'px-1.5 py-1.25 phone:px-1 phone:py-0.75'
            : 'px-3 pt-2.5 pb-2 short:px-2.5 short:py-1.5',
          busy && 'opacity-65'
        )}
        onSubmit={event => {
          event.preventDefault();
          submit();
        }}
      >
        <div className={cn('flex min-w-0 items-end', isRow ? 'gap-2' : 'gap-2.5')}>
          {leading}
          <Textarea
            ref={inputRef}
            rows={1}
            value={value}
            maxLength={maxLength}
            placeholder={placeholder}
            aria-label={label}
            // No `disabled`: perdería el foco con cada envío y cerraría el teclado del teléfono.
            readOnly={busy}
            // La caja completa dibuja el foco: un segundo borde dentro se vería doble.
            className={cn(
              'min-h-9 min-w-0 flex-1 resize-none self-center rounded-sm border-0 bg-transparent px-1 py-1.5 text-[14.5px] leading-[1.45] shadow-none placeholder:truncate focus:bg-transparent focus-visible:outline-none',
              isRow ? 'max-h-[calc(3*1.45em+12px)] overflow-x-hidden' : 'max-h-35 short:max-h-21'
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
          <div className={cn('flex shrink-0 flex-col items-center gap-0.75', isRow && 'w-11.5')}>
            {counter}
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
        </div>
        {toolbar && (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 border-t border-line-soft pt-1.5">
            {toolbar}
          </div>
        )}
      </form>
    </div>
  );
}
