import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';

import { type AccountRole, startConnection } from '@/api/accounts';
import { downloadMasterKey, finishStep, type InstallState, saveTwitchApp } from '@/api/install';
import { ActionButton } from '@/components/action-button';
import { AddPasskeyButton } from '@/components/add-passkey-button';
import { EntryPage } from '@/components/entry-page';
import { Field } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { OutsideLink, ReturnAddress } from '@/components/outside-pieces';
import { TwitchIcon } from '@/components/twitch-icon';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useAddPasskey } from '@/hooks/use-add-passkey';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { hasSpaces, MAX_KEY_LENGTH, NO_SPACES } from '@/lib/key-text';
import { leaveTo } from '@/lib/leave';
import { INLINE_LINK } from '@/lib/link';
import { describePasskeyError } from '@/lib/passkey-error';

import { type StepProps, useFinishStep } from './steps';

const TWITCH_CONSOLE_URL = 'https://dev.twitch.tv/console/apps';

/** La copia de la clave maestra: no se sigue sin haberla descargado y guardado. */
export function SaveKeyStep({ onDone }: StepProps) {
  const checkboxId = useId();
  const [isSaved, setIsSaved] = useState(false);
  const download = useMutation({ mutationFn: downloadMasterKey });
  const finish = useFinishStep('save_key', onDone);
  const error = download.error ?? finish.error;
  let missing: string | null = null;
  if (!download.isSuccess) missing = 'Primero descarga la copia.';
  else if (!isSaved) missing = 'Marca la casilla cuando la hayas guardado.';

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
        missing={missing}
        onClick={() => finish.mutate()}
      >
        Continuar
      </ActionButton>
    </EntryPage>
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
  const isComplete =
    isKnown || [clientId, clientSecret].every(key => key !== '' && !hasSpaces(key));

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (isPending) return;
    if (isKnown) finish.mutate();
    else save.mutate({ client_id: clientId, client_secret: clientSecret });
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
              autoCapitalize="none"
              maxLength={MAX_KEY_LENGTH}
              error={hasSpaces(clientId) ? NO_SPACES : null}
              spellCheck={false}
              required
              value={clientId}
              onChange={event => setClientId(event.target.value.trim())}
            />
            <Field
              label="Secreto de cliente"
              maxLength={MAX_KEY_LENGTH}
              error={hasSpaces(clientSecret) ? NO_SPACES : null}
              type="password"
              autoComplete="new-password"
              required
              value={clientSecret}
              onChange={event => setClientSecret(event.target.value.trim())}
            />
          </>
        )}
        <ActionButton
          type="submit"
          isPending={isPending}
          pendingLabel="Comprobando con Twitch..."
          blocked={!isComplete}
        >
          Continuar
        </ActionButton>
      </form>
    </EntryPage>
  );
}

/** El último paso. Vincular lleva a Twitch y de ahí a la app, así que antes se da por terminada. */
export function ChannelStep({ state, onDone }: StepProps & { state: InstallState }) {
  const connect = useOutsideTrip(async (role: AccountRole) => {
    // Primero la ida: si falla, este paso sigue abierto.
    const page = await startConnection(role);
    await finishStep('channel');
    return page;
  });
  const passkey = useAddPasskey();
  const finish = useMutation({
    mutationFn: () => finishStep('channel'),
    onSuccess: ({ step }) => (step === 'done' ? leaveTo('/') : onDone(step)),
  });

  let notice: ReactNode = null;
  if (connect.error ?? finish.error) {
    notice = <Notice tone="error">{(connect.error ?? finish.error)?.message}</Notice>;
  } else if (passkey.add.error) {
    notice = <Notice tone="error">{describePasskeyError(passkey.add.error, true)}</Notice>;
  } else if (passkey.add.isSuccess) {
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
