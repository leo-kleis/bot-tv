import { TriangleAlert } from 'lucide-react';
import { type Ref, useRef, useState } from 'react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  /** Pregunta que nombra a quién o qué afecta: "¿Banear a Ana?". */
  title: string;
  /** Qué va a pasar. */
  description: string;
  /** `danger` si no se puede deshacer o quita acceso. */
  tone: 'danger' | 'warning';
  /** El botón nombra su acción ("Banear usuario"). Sin él, la ventana solo informa. */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Pide un texto opcional, que llega a `onConfirm`. */
  inputLabel?: string;
  /** Con él, no se puede confirmar hasta escribir este mismo texto. */
  requiredText?: string;
  /** La acción está en curso: no se puede repetir ni cerrar. */
  pending?: boolean;
  onConfirm?: (text: string) => void;
  onCancel: () => void;
  /** Falso cuando el botón atrás debe seguir su curso, como al salir de la app. */
  closeOnBack?: boolean;
}

type ConfirmFormProps = Pick<
  ConfirmDialogProps,
  'inputLabel' | 'requiredText' | 'confirmLabel' | 'cancelLabel' | 'tone' | 'pending' | 'onConfirm'
> & { inputRef: Ref<HTMLInputElement> };

/** Aparte de la ventana para que el texto escrito se descarte al cerrarla. */
function ConfirmForm({
  inputRef,
  inputLabel,
  requiredText = '',
  confirmLabel,
  cancelLabel,
  tone,
  pending,
  onConfirm,
}: ConfirmFormProps) {
  const [text, setText] = useState('');
  const isMissing = requiredText !== '' && text.trim().toLowerCase() !== requiredText.toLowerCase();
  return (
    <form
      className="w-full"
      onSubmit={event => {
        event.preventDefault();
        if (!pending && !isMissing) onConfirm?.(text);
      }}
    >
      {inputLabel && (
        <Input
          ref={inputRef}
          className="mb-5"
          value={text}
          placeholder={inputLabel}
          aria-label={inputLabel}
          disabled={pending}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={requiredText === ''}
          onChange={event => setText(event.target.value)}
        />
      )}
      <div className="flex flex-wrap gap-3 short:gap-2">
        <AlertDialogCancel
          type="button"
          disabled={pending}
          className="min-w-max flex-1 short:min-h-8.5"
        >
          {cancelLabel}
        </AlertDialogCancel>
        {confirmLabel && (
          <Button
            type="submit"
            variant={tone === 'danger' ? 'destructive' : 'default'}
            disabled={pending}
            blocked={isMissing}
            className="min-w-max flex-1 short:min-h-8.5"
          >
            {pending && <Spinner aria-hidden="true" />}
            {confirmLabel}
          </Button>
        )}
      </div>
    </form>
  );
}

/** Pide confirmar antes de una acción que afecta a otros o que no se puede deshacer. */
export function ConfirmDialog({
  open,
  title,
  description,
  tone,
  confirmLabel,
  cancelLabel = 'Cancelar',
  inputLabel,
  requiredText,
  pending = false,
  onConfirm,
  onCancel,
  closeOnBack = true,
}: ConfirmDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function cancel(): void {
    if (!pending) onCancel();
  }

  useBackToClose(open && closeOnBack, cancel, pending);

  return (
    <AlertDialog open={open} onOpenChange={isOpen => !isOpen && cancel()}>
      <AlertDialogContent
        onOverlayClick={cancel}
        onOpenAutoFocus={event => {
          if (!inputRef.current) return;
          event.preventDefault();
          inputRef.current.focus();
        }}
      >
        <TriangleAlert
          aria-hidden="true"
          className={cn(
            'mb-5 size-11 shrink-0 short:mb-1.5 short:size-6',
            tone === 'danger' ? 'text-destructive' : 'text-warning'
          )}
        />
        <AlertDialogTitle className="mb-3 wrap-anywhere short:mb-1">{title}</AlertDialogTitle>
        <AlertDialogDescription className="mb-6 short:mb-3">{description}</AlertDialogDescription>
        <ConfirmForm
          inputRef={inputRef}
          inputLabel={inputLabel}
          requiredText={requiredText}
          confirmLabel={confirmLabel}
          cancelLabel={cancelLabel}
          tone={tone}
          pending={pending}
          onConfirm={onConfirm}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}
