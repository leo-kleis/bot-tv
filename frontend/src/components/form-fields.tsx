import { Check, Circle, X } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { describeEmailProblem, MAX_EMAIL_LENGTH } from '@/lib/email';
import {
  checkPassword,
  isValidPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from '@/lib/password';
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
          aria-label={`Mostrar ${label.toLowerCase()}`}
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

interface RuleProps {
  isMet: boolean;
  /** Ya se escribió y no lo cumple: deja de ser una ayuda y pasa a ser un error. */
  isFailed: boolean;
  children: ReactNode;
}

function Rule({ isMet, isFailed, children }: RuleProps) {
  const Icon = isMet ? Check : isFailed ? X : Circle;
  return (
    <span
      className={cn(
        'flex items-start gap-1.5',
        isMet && 'text-success',
        !isMet && isFailed && 'text-destructive'
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>
        {children}
        <span className="sr-only">{isMet ? ', listo' : ', falta'}</span>
      </span>
    </span>
  );
}

interface EmailFieldProps extends Omit<FieldProps, 'type' | 'error' | 'hint' | 'value'> {
  value: string;
}

/** Correo con que se puede tener una cuenta. Dice qué está mal al salir del campo. */
export function EmailField({ value, onBlur, ...props }: EmailFieldProps) {
  const [isLeft, setIsLeft] = useState(false);
  return (
    <Field
      type="email"
      autoCapitalize="none"
      spellCheck={false}
      maxLength={MAX_EMAIL_LENGTH}
      placeholder="tu.nombre@gmail.com"
      required
      value={value}
      hint="Por ahora, solo de @gmail.com."
      error={isLeft && value ? describeEmailProblem(value) : null}
      onBlur={event => {
        setIsLeft(true);
        onBlur?.(event);
      }}
      {...props}
    />
  );
}

interface NewPasswordFieldsProps {
  label: string;
  /** Avisa la contraseña cuando ya sirve y está escrita igual dos veces; si no, null. */
  onChange: (password: string | null) => void;
}

/** Contraseña nueva, escrita dos veces, con lo que se le pide a la vista. */
export function NewPasswordFields({ label, onChange }: NewPasswordFieldsProps) {
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [isPasswordLeft, setIsPasswordLeft] = useState(false);
  const [isRepeatedLeft, setIsRepeatedLeft] = useState(false);
  const { hasLength, hasSymbol, isVisible } = checkPassword(password);
  const isFailed = isPasswordLeft && password !== '';
  const isSame = repeated !== '' && repeated === password;
  const isDifferent = isRepeatedLeft && repeated !== '' && !isSame;

  function update(nextPassword: string, nextRepeated: string): void {
    setPassword(nextPassword);
    setRepeated(nextRepeated);
    const isReady = isValidPassword(nextPassword) && nextPassword === nextRepeated;
    onChange(isReady ? nextPassword : null);
  }

  return (
    <>
      <PasswordField
        isNew
        label={label}
        required
        value={password}
        aria-invalid={(isFailed && !isValidPassword(password)) || undefined}
        hint={
          <span className="grid gap-1">
            <Rule isMet={hasLength} isFailed={isFailed}>
              De {MIN_PASSWORD_LENGTH} a {MAX_PASSWORD_LENGTH} caracteres. Una frase sirve
            </Rule>
            <Rule isMet={hasSymbol} isFailed={isFailed}>
              Al menos un signo, como ! ? . , - _ @ #
            </Rule>
            {!isVisible && (
              <Rule isMet={false} isFailed>
                Tiene un carácter invisible: escríbela en vez de pegarla
              </Rule>
            )}
            <span>
              Acepta letras, números, espacios y signos. No puede estar en listas de contraseñas
              filtradas.
            </span>
          </span>
        }
        onBlur={() => setIsPasswordLeft(true)}
        onChange={event => update(event.target.value, repeated)}
      />
      <PasswordField
        isNew
        label={`Repite la ${label.toLowerCase()}`}
        required
        value={repeated}
        aria-invalid={isDifferent || undefined}
        hint={
          <Rule isMet={isSame} isFailed={isDifferent}>
            Igual a la de arriba
          </Rule>
        }
        onBlur={() => setIsRepeatedLeft(true)}
        onChange={event => update(password, event.target.value)}
      />
    </>
  );
}
