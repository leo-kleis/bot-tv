import { useMutation } from '@tanstack/react-query';
import { Copy, Download, ExternalLink, Mail } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';

import { type AccountRole, startConnection } from '@/api/accounts';
import {
  downloadMasterKey,
  finishStep,
  type InstallState,
  type InstallStep,
  saveTwitchApp,
  tryMail,
} from '@/api/install';
import { addPasskey } from '@/api/passkeys';
import { ActionButton } from '@/components/action-button';
import { AddPasskeyButton } from '@/components/add-passkey-button';
import { EntryPage } from '@/components/entry-page';
import { Field } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { TwitchIcon } from '@/components/twitch-icon';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useTwitchTrip } from '@/hooks/use-twitch-trip';
import { leaveTo } from '@/lib/leave';
import { INLINE_LINK, LINK } from '@/lib/link';
import { describePasskeyError } from '@/lib/passkey-error';

const TWITCH_CONSOLE_URL = 'https://dev.twitch.tv/console/apps';
const GMAIL_PASSWORD_URL = 'https://support.google.com/accounts/answer/185833?hl=es';

interface StepProps {
  onDone: (next: InstallStep) => void;
}

function useFinishStep(step: InstallStep, onDone: StepProps['onDone']) {
  return useMutation({
    mutationFn: () => finishStep(step),
    onSuccess: ({ step: next }) => onDone(next),
  });
}

function OutsideLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
      {children}
      <ExternalLink aria-hidden="true" className="ml-1 inline size-3 align-baseline" />
      <span className="sr-only"> (se abre en otra pestaña)</span>
    </a>
  );
}

/** La copia de la clave maestra: no se sigue sin haberla descargado y guardado. */
export function SaveKeyStep({ onDone }: StepProps) {
  const checkboxId = useId();
  const [isSaved, setIsSaved] = useState(false);
  const download = useMutation({ mutationFn: downloadMasterKey });
  const finish = useFinishStep('save_key', onDone);
  const error = download.error ?? finish.error;
  const isReady = download.isSuccess && isSaved;

  return (
    <EntryPage
      title="Guarda la clave maestra"
      text="Abre todo lo que la app guarda cifrado, y se pide para instalarla en otro equipo. Si la pierdes, cada persona tendrá que conectar sus cuentas otra vez."
      notice={error && <Notice tone="error">{error.message}</Notice>}
    >
      <ActionButton
        variant="secondary"
        isPending={download.isPending}
        pendingLabel="Descargando..."
        icon={<Download aria-hidden="true" className="size-4.5" />}
        onClick={() => download.mutate()}
      >
        {download.isSuccess ? 'Descargarla otra vez' : 'Descargar la copia'}
      </ActionButton>
      <div className="flex items-start gap-2.5 text-body-sm text-soft-foreground">
        <Checkbox
          id={checkboxId}
          checked={isSaved}
          onCheckedChange={checked => setIsSaved(checked === true)}
        />
        <label htmlFor={checkboxId}>La guardé fuera de este computador.</label>
      </div>
      <ActionButton
        isPending={finish.isPending}
        pendingLabel="Continuando..."
        blocked={!isReady || finish.isPending}
        aria-describedby={isReady ? undefined : `${checkboxId}-missing`}
        onClick={() => finish.mutate()}
      >
        Continuar
      </ActionButton>
      {!isReady && (
        <p id={`${checkboxId}-missing`} className="text-center text-caption text-muted-foreground">
          {download.isSuccess
            ? 'Marca la casilla cuando la hayas guardado.'
            : 'Primero descarga la copia.'}
        </p>
      )}
    </EntryPage>
  );
}

function ReturnAddress({ address }: { address: string }) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(address);
    setIsCopied(true);
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-line-soft bg-well py-1.5 pr-1.5 pl-3">
      <code className="min-w-0 flex-1 text-body-sm wrap-anywhere">{address}</code>
      <Button size="sm" variant="secondary" onClick={() => void copy().catch(() => undefined)}>
        <Copy aria-hidden="true" />
        {isCopied ? 'Copiada' : 'Copiar'}
      </Button>
      <span role="status" className="sr-only">
        {isCopied && 'Dirección copiada'}
      </span>
    </div>
  );
}

/** La aplicación de Twitch. Si ya venía de la versión anterior, solo se confirma. */
export function TwitchStep({ state, onDone }: StepProps & { state: InstallState }) {
  const [isReplacing, setIsReplacing] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const finish = useFinishStep('twitch', onDone);
  const save = useMutation({ mutationFn: saveTwitchApp, onSuccess: () => finish.mutate() });
  const error = save.error ?? finish.error;
  const isPending = save.isPending || finish.isPending;
  const isKnown = Boolean(state.client_id) && !isReplacing;

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (isPending) return;
    if (isKnown) finish.mutate();
    else save.mutate({ client_id: clientId.trim(), client_secret: clientSecret.trim() });
  }

  return (
    <EntryPage
      title="Aplicación de Twitch"
      text={
        isKnown ? (
          <>
            Ya tenías una registrada. En la{' '}
            <OutsideLink href={TWITCH_CONSOLE_URL}>consola de Twitch</OutsideLink>, comprueba que
            tenga esta dirección de retorno.
          </>
        ) : (
          <>
            Créala en la <OutsideLink href={TWITCH_CONSOLE_URL}>consola de Twitch</OutsideLink> con
            esta dirección de retorno, y copia sus dos claves.
          </>
        )
      }
      notice={error && <Notice tone="error">{error.message}</Notice>}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <ReturnAddress address={state.redirect_uri ?? ''} />
        {isKnown ? (
          <p className="text-body-sm text-soft-foreground">
            Id. de cliente: <code className="wrap-anywhere">{state.client_id}</code>.{' '}
            <button type="button" className={INLINE_LINK} onClick={() => setIsReplacing(true)}>
              Usar otra
            </button>
          </p>
        ) : (
          <>
            <Field
              label="Id. de cliente"
              autoComplete="off"
              spellCheck={false}
              required
              value={clientId}
              onChange={event => setClientId(event.target.value)}
            />
            <Field
              label="Secreto de cliente"
              type="password"
              autoComplete="off"
              required
              value={clientSecret}
              onChange={event => setClientSecret(event.target.value)}
            />
          </>
        )}
        <ActionButton type="submit" isPending={isPending} pendingLabel="Comprobando con Twitch...">
          Continuar
        </ActionButton>
      </form>
    </EntryPage>
  );
}

/** Desde dónde salen los correos. La prueba confirma, de paso, el de quien administra. */
export function MailStep({ state, onDone }: StepProps & { state: InstallState }) {
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const attempt = useMutation({ mutationFn: tryMail });
  const finish = useFinishStep('mail', onDone);
  const error = attempt.error ?? finish.error;
  const isReady = attempt.isSuccess || state.has_mail === true;

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!attempt.isPending) attempt.mutate({ address: address.trim(), password });
  }

  let notice: ReactNode = null;
  if (error) notice = <Notice tone="error">{error.message}</Notice>;
  else if (attempt.isSuccess) {
    notice = (
      <Notice tone="success">
        Enviamos una prueba a {state.email}. Su enlace confirma tu correo: puedes abrirlo ahora o
        más tarde.
      </Notice>
    );
  }

  return (
    <EntryPage
      title="Correo"
      text="Desde aquí salen las invitaciones, los avisos y la recuperación de contraseñas."
      notice={notice}
    >
      <Alert role="note" className="px-3.5 py-2.5">
        <Mail aria-hidden="true" />
        <AlertDescription className="text-body-sm">
          Usa una cuenta de Gmail creada solo para esto, con verificación en dos pasos.
        </AlertDescription>
      </Alert>
      <form className="grid gap-4" onSubmit={submit}>
        <Field
          label="Correo de Gmail"
          type="email"
          autoComplete="off"
          required
          value={address}
          onChange={event => setAddress(event.target.value)}
        />
        <Field
          label="Contraseña de aplicación"
          type="password"
          autoComplete="off"
          required
          hint={
            <a href={GMAIL_PASSWORD_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
              Cómo crearla
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
          }
          value={password}
          onChange={event => setPassword(event.target.value)}
        />
        <ActionButton
          type="submit"
          variant={isReady ? 'secondary' : 'default'}
          isPending={attempt.isPending}
          pendingLabel="Enviando..."
        >
          {attempt.isSuccess ? 'Enviar otra prueba' : 'Enviar una prueba'}
        </ActionButton>
      </form>
      {isReady ? (
        <ActionButton
          isPending={finish.isPending}
          pendingLabel="Continuando..."
          onClick={() => finish.mutate()}
        >
          Continuar
        </ActionButton>
      ) : (
        <Button
          variant="ghost"
          className="min-h-11 w-full"
          blocked={finish.isPending}
          onClick={() => finish.mutate()}
        >
          Más tarde
        </Button>
      )}
    </EntryPage>
  );
}

/** El último paso. Vincular lleva a Twitch y de ahí a la app, así que antes se da por terminada. */
export function ChannelStep({ state, onDone }: StepProps & { state: InstallState }) {
  const connect = useTwitchTrip(async (role: AccountRole) => {
    // Primero la ida: si falla, este paso sigue abierto.
    const page = await startConnection(role);
    await finishStep('channel');
    return page;
  });
  const passkey = useMutation({ mutationFn: addPasskey });
  const finish = useMutation({
    mutationFn: () => finishStep('channel'),
    onSuccess: ({ step }) => (step === 'done' ? leaveTo('/') : onDone(step)),
  });

  let notice: ReactNode = null;
  if (connect.error ?? finish.error) {
    notice = <Notice tone="error">{(connect.error ?? finish.error)?.message}</Notice>;
  } else if (passkey.error) {
    notice = <Notice tone="error">{describePasskeyError(passkey.error, true)}</Notice>;
  } else if (passkey.isSuccess) {
    notice = <Notice tone="success">Llave de acceso agregada. Ya puedes entrar con ella.</Notice>;
  }

  return (
    <EntryPage
      title="Tu canal"
      text={
        state.channel
          ? `Tu canal ${state.channel} ya está vinculado, y sus datos quedaron en tu cuenta.`
          : 'Entra a Twitch con la cuenta de tu canal. Después podrás usarla para entrar aquí.'
      }
      notice={notice}
    >
      <div className="grid gap-2.5">
        {state.channel ? (
          <ActionButton
            isPending={finish.isPending}
            pendingLabel="Abriendo..."
            onClick={() => finish.mutate()}
          >
            Abrir la app
          </ActionButton>
        ) : (
          <ActionButton
            isPending={connect.isLeaving}
            pendingLabel="Abriendo Twitch..."
            icon={<TwitchIcon className="size-4.5" />}
            onClick={() => connect.go('broadcaster')}
          >
            Vincular Twitch
          </ActionButton>
        )}
        <AddPasskeyButton passkey={passkey} />
        {!state.channel && (
          <Button
            variant="ghost"
            className="min-h-11 w-full"
            blocked={connect.isLeaving}
            onClick={() => connect.go('bot')}
          >
            Usar solo una cuenta Bot
          </Button>
        )}
      </div>
    </EntryPage>
  );
}
