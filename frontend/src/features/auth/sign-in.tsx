import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useMutation, useQuery } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { ActionButton } from '@/components/action-button';
import { EntryPage } from '@/components/entry-page';
import { MAX_EMAIL_LENGTH } from '@/lib/email';
import { LINK } from '@/lib/link';
import { ApiError } from '@/api/client';
import { answerWithPasskey } from '@/api/passkeys';
import {
  sessionQuery,
  type SignedIn,
  signIn,
  signInWithCode,
  signInWithPasskey,
  startTwitchSignIn,
} from '@/api/session';
import { Field, PasswordField } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { TwitchIcon } from '@/components/twitch-icon';
import { Button } from '@/components/ui/button';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { formatTime } from '@/lib/format';
import { describePasskeyError } from '@/lib/passkey-error';
import { ENTRY_PATHS } from '@/lib/paths';

import { enterApp, useSignInParams } from './entry-params';

const CODE_LENGTH = 6;
const MINUTE_MS = 60_000;
const TWITCH_ICON = <TwitchIcon className="size-4.5" />;

/** Cómo terminó la ida a Twitch cuando no se entró. Los códigos los pone el servidor. */
const TWITCH_FAILURES: Record<string, string> = {
  not_linked: 'Esa cuenta de Twitch no está vinculada a ninguna cuenta de bot-tv.',
  cancelled: 'Cancelaste la entrada en Twitch.',
  expired: 'El intento venció. Entra con Twitch otra vez.',
  invalid: 'La respuesta de Twitch no era de este intento. Prueba otra vez.',
  failed: 'Twitch no completó la entrada. Prueba otra vez en unos minutos.',
};

function describeTwitchFailure(result: string | null): string | null {
  if (!result) return null;
  // Lo que venga en la dirección lo puede escribir cualquiera.
  return TWITCH_FAILURES[Object.hasOwn(TWITCH_FAILURES, result) ? result : 'failed'] ?? null;
}

/** Hora desde la que se puede probar, en minutos completos: decir una anterior haría fallar. */
function describeWait(until: string | null): string {
  if (!until) return 'Demasiados intentos. Espera un momento.';
  const minute = new Date(Math.ceil(new Date(until).getTime() / MINUTE_MS) * MINUTE_MS);
  return `Pausamos la entrada por seguridad. Prueba desde las ${formatTime(minute.toISOString())}.`;
}

function describeFailure(error: Error): string {
  if (error instanceof ApiError && error.code === 'too_many') return describeWait(error.until);
  return error.message;
}

function describeCodeFailure(error: Error): string {
  if (error instanceof ApiError && error.code === 'bad_link') {
    return 'El código venció. Vuelve a entrar para recibir otro.';
  }
  return describeFailure(error);
}

function describePasskeyFailure(error: Error): string {
  return error instanceof ApiError ? describeFailure(error) : describePasskeyError(error);
}

function Or() {
  return (
    <div className="flex items-center gap-3 text-caption text-muted-foreground before:h-px before:flex-1 before:bg-line-soft after:h-px after:flex-1 after:bg-line-soft">
      o
    </div>
  );
}

interface PasswordFormProps {
  /** Reemplaza al botón que la abrió, que tenía el foco. */
  takesFocus: boolean;
  /** Es la única forma de entrar que hay, así que lleva el botón principal. */
  isMain: boolean;
  onSignedIn: (result: SignedIn) => void;
}

function PasswordForm({ takesFocus, isMain, onSignedIn }: PasswordFormProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<HTMLInputElement>(null);
  const enter = useMutation({
    mutationFn: signIn,
    onSuccess: onSignedIn,
    onError: () => {
      setPassword('');
      passwordRef.current?.focus();
    },
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!enter.isPending) enter.mutate({ identifier, password });
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {enter.error && <Notice tone="error">{describeFailure(enter.error)}</Notice>}
      <Field
        autoFocus={takesFocus}
        label="Correo o usuario de Twitch"
        autoComplete="username"
        maxLength={MAX_EMAIL_LENGTH}
        autoCapitalize="none"
        spellCheck={false}
        required
        value={identifier}
        onChange={event => setIdentifier(event.target.value)}
      />
      <PasswordField
        ref={passwordRef}
        label="Contraseña"
        required
        value={password}
        onChange={event => setPassword(event.target.value)}
        hint={
          <span className="flex flex-wrap justify-between gap-x-3 gap-y-1">
            <span>La de bot-tv, no la de Twitch.</span>
            <Link to={ENTRY_PATHS.recover} className={LINK}>
              ¿Olvidaste tu contraseña?
            </Link>
          </span>
        }
      />
      <ActionButton
        type="submit"
        variant={isMain ? 'default' : 'secondary'}
        isPending={enter.isPending || enter.isSuccess}
        pendingLabel="Entrando..."
      >
        Entrar
      </ActionButton>
    </form>
  );
}

/** Desde un equipo nuevo, si la cuenta lo pide: el código que llegó al correo. */
function CodePage({
  codeKey,
  onSignedIn,
  onRestart,
}: {
  codeKey: string;
  onSignedIn: (result: SignedIn) => void;
  onRestart: () => void;
}) {
  const [code, setCode] = useState('');
  const check = useMutation({
    mutationFn: signInWithCode,
    onSuccess: onSignedIn,
    onError: () => setCode(''),
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!check.isPending) check.mutate({ key: codeKey, code });
  }

  return (
    <EntryPage
      title="Escribe el código"
      text="Es la primera vez que entras desde este equipo. Te enviamos un código al correo; vence en 10 minutos."
    >
      <form className="grid gap-4" onSubmit={submit}>
        <Field
          label="Código"
          inputMode="numeric"
          autoComplete="one-time-code"
          minLength={CODE_LENGTH}
          maxLength={CODE_LENGTH}
          required
          className="text-center text-h3 tracking-[0.4em] tabular-nums"
          value={code}
          error={check.error && describeCodeFailure(check.error)}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
        />
        <ActionButton
          type="submit"
          isPending={check.isPending || check.isSuccess}
          pendingLabel="Entrando..."
        >
          Entrar
        </ActionButton>
      </form>
      <p className="text-center text-body-sm">
        <button type="button" className={LINK} onClick={onRestart}>
          Volver a entrar
        </button>
      </p>
    </EntryPage>
  );
}

/** Entrar con Twitch, con una llave de acceso o con contraseña. */
export function SignInPage() {
  const params = useSignInParams();
  const session = useQuery(sessionQuery());
  const [codeKey, setCodeKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(() => describeTwitchFailure(params.result));
  const [isFormOpen, setIsFormOpen] = useState(false);

  // Con otra pestaña ya adentro, no hay nada que hacer aquí.
  const isInside = Boolean(session.data?.account);
  useEffect(() => {
    if (isInside) enterApp(params.returnTo);
  }, [isInside, params.returnTo]);

  function finish(result: SignedIn): void {
    setFailure(null);
    if (result.code_key) setCodeKey(result.code_key);
    else enterApp(params.returnTo);
  }

  const twitch = useOutsideTrip(startTwitchSignIn, error => setFailure(error.message));
  const passkey = useMutation({
    mutationFn: async () => signInWithPasskey(await answerWithPasskey()),
    onSuccess: finish,
    onError: error => setFailure(describePasskeyFailure(error)),
  });

  if (codeKey) {
    return <CodePage codeKey={codeKey} onSignedIn={finish} onRestart={() => setCodeKey(null)} />;
  }

  const canUseTwitch = session.data?.can_use_twitch ?? false;
  const canUsePasskey = (session.data?.can_use_passkey ?? false) && browserSupportsWebAuthn();
  const hasOtherWays = canUseTwitch || canUsePasskey;
  const isAnotherTwitch = params.result === 'not_linked';

  let notice: ReactNode = null;
  if (failure) notice = <Notice tone="error">{failure}</Notice>;
  else if (session.isError) notice = <Notice tone="error">{session.error.message}</Notice>;
  else if (params.deleted) {
    notice = (
      <Notice tone="success">
        Tu cuenta se borró, con todo lo que guardaba.
        {params.deleted === 'servidor' &&
          ' Para volver a usar la app, ciérrala y ábrela en el servidor: empieza por la instalación.'}
      </Notice>
    );
  } else if (params.isExpired) {
    notice = (
      <Notice tone="warning">
        Tu sesión terminó. Entra de nuevo
        {params.returnName && ` y vuelves a ${params.returnName}`}.
      </Notice>
    );
  }

  return (
    <EntryPage title="Entrar" notice={notice}>
      {hasOtherWays && (
        <div className="grid gap-2.5">
          {canUseTwitch && (
            <ActionButton
              isPending={twitch.isLeaving}
              pendingLabel="Abriendo Twitch..."
              icon={TWITCH_ICON}
              onClick={() => twitch.go({ volver: params.returnTo, asks_account: isAnotherTwitch })}
            >
              {isAnotherTwitch ? 'Elegir otra cuenta de Twitch' : 'Entrar con Twitch'}
            </ActionButton>
          )}
          {canUsePasskey && (
            <ActionButton
              variant={canUseTwitch ? 'secondary' : 'default'}
              isPending={passkey.isPending || passkey.isSuccess}
              pendingLabel="Esperando la llave..."
              icon={<KeyRound aria-hidden="true" className="size-4.5" />}
              onClick={() => passkey.mutate()}
            >
              Usar llave de acceso
            </ActionButton>
          )}
        </div>
      )}
      {hasOtherWays && <Or />}
      {isFormOpen || (!hasOtherWays && !session.isPending) ? (
        <PasswordForm takesFocus={isFormOpen} isMain={!hasOtherWays} onSignedIn={finish} />
      ) : (
        hasOtherWays && (
          <Button variant="ghost" className="min-h-11 w-full" onClick={() => setIsFormOpen(true)}>
            Entrar con contraseña
          </Button>
        )
      )}
      <p className="text-center text-caption text-muted-foreground">
        ¿Primera vez? Abre el enlace de tu invitación.
      </p>
    </EntryPage>
  );
}
