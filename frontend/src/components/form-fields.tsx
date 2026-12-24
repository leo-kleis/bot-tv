import { Check, Circle } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isLongEnough, MIN_PASSWORD_LENGTH } from '@/lib/password';
import { cn } from '@/lib/utils';

interface FieldProps extends Omit<ComponentProps<typeof Input>, 'id'> {
  label: string;
  hint?: ReactNode;
  /** Qué está mal en este campo. Reemplaza a la ayuda. */
  error?: string | null;
}

function Description({ id, hint, error }: Pick<FieldProps, 'hint' | 'error'> & { id: string }) {
  if (error) {
    return (
      <p id={id} role="alert" className="text-caption text-destructive">
        {error}
      </p>
    );
  }
  if (!hint) return null;
  return (
    <div id={id} className="text-caption text-muted-foreground">
      {hint}
    </div>
  );
}

/** Un campo de texto con su nombre arriba y su ayuda debajo. */
export function Field({ label, hint, error, ...props }: FieldProps) {
  const id = useId();
  const hasDescription = Boolean(error ?? hint);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={hasDescription ? `${id}-description` : undefined}
        {...props}
      />
      <Description id={`${id}-description`} hint={hint} error={error} />
    </div>
  );
}

interface PasswordFieldProps extends Omit<FieldProps, 'type' | 'autoComplete'> {
  /** Se está eligiendo una nueva: el navegador ofrece crear una en vez de llenar la guardada. */
  isNew?: boolean;
}

/** Contraseña, con un botón para verla mientras se escribe. */
export function PasswordField({ label, hint, error, isNew = false, ...props }: PasswordFieldProps) {
  const id = useId();
  const [isShown, setIsShown] = useState(false);
  const hasDescription = Boolean(error ?? hint);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={isShown ? 'text' : 'password'}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          spellCheck={false}
          className="pr-22"
          aria-invalid={error ? true : undefined}
          aria-describedby={hasDescription ? `${id}-description` : undefined}
          {...props}
        />
        <button
          type="button"
          aria-label="Mostrar contraseña"
          aria-pressed={isShown}
          className="absolute inset-y-0 right-0 rounded-lg px-3.5 text-caption font-semibold text-muted-foreground -outline-offset-2 transition-colors hover:text-foreground"
          onClick={() => setIsShown(shown => !shown)}
        >
          {isShown ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
      <Description id={`${id}-description`} hint={hint} error={error} />
    </div>
  );
}

function Rule({ isMet, children }: { isMet: boolean; children: ReactNode }) {
  const Icon = isMet ? Check : Circle;
  return (
    <span className={cn('flex items-center gap-1.5', isMet && 'text-success')}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
      <span className="sr-only">{isMet ? ', listo' : ', falta'}</span>
    </span>
  );
}

/** Contraseña nueva, con lo que se le pide a la vista mientras se escribe. */
export function NewPasswordField({
  value,
  ...props
}: Omit<PasswordFieldProps, 'hint' | 'isNew' | 'value'> & { value: string }) {
  return (
    <PasswordField
      isNew
      value={value}
      hint={
        <span className="grid gap-1">
          <Rule isMet={isLongEnough(value)}>
            Al menos {MIN_PASSWORD_LENGTH} caracteres. Una frase sirve
          </Rule>
          <span>No puede estar en listas de contraseñas filtradas.</span>
        </span>
      }
      {...props}
    />
  );
}
