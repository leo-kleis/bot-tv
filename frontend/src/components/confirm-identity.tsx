import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useMutation, useQuery } from '@tanstack/react-query';
import { KeyRound, Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { answerWithPasskey } from '@/api/passkeys';
import { confirmIdentity, confirmWithTwitch, sessionQuery } from '@/api/session';
import { ActionButton } from '@/components/action-button';
import { PasswordField } from '@/components/form-fields';
import { Notice } from '@/components/notice';
import { TwitchIcon } from '@/components/twitch-icon';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useBackToClose } from '@/hooks/use-back-to-close';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { focusFirstField } from '@/lib/focus';
import { useIdentityQuestion } from '@/lib/identity';
import { describePasskeyError } from '@/lib/passkey-error';
import { PATHS, viewOf } from '@/lib/paths';

interface PasswordFormProps {
  /** Aparece con la ventana ya abierta, así que pide el foco por su cuenta. */
  takesFocus: boolean;
  onConfirmed: () => void;
}

function PasswordForm({ takesFocus, onConfirmed }: PasswordFormProps) {
  const [password, setPassword] = useState('');
  const confirm = useMutation({
    mutationFn: confirmIdentity,
    onSuccess: onConfirmed,
    onError: () => setPassword(''),
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!confirm.isPending) confirm.mutate({ password });
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <PasswordField
        autoFocus={takesFocus}
        label="Contraseña"
        required
        value={password}
        error={
          confirm.error?.message &&
          // El servidor habla del correo, que aquí no se escribe.
          ('code' in confirm.error && confirm.error.code === 'wrong_data'
            ? 'La contraseña no coincide.'
            : confirm.error.message)
        }
        onChange={event => setPassword(event.target.value)}
      />
      <ActionButton type="submit" isPending={confirm.isPending} pendingLabel="Comprobando...">
        Confirmar
      </ActionButton>
    </form>
  );
}

/** Las vistas que cuentan cómo salió la ida a Twitch. */
const TWITCH_VIEWS: ReadonlySet<string> = new Set([PATHS.settings, PATHS.admin]);

function Ways({ onConfirmed }: { onConfirmed: () => void }) {
  const { data: session } = useQuery(sessionQuery());
  const canUsePasskey = (session?.can_use_passkey ?? false) && browserSupportsWebAuthn();
  const path = window.location.pathname;
  const canUseTwitch = Boolean(session?.twitch_id) && TWITCH_VIEWS.has(viewOf(path));
  const [usesPassword, setUsesPassword] = useState(false);

  const passkey = useMutation({
    mutationFn: async () => confirmIdentity(await answerWithPasskey()),
    onSuccess: onConfirmed,
  });
  const twitch = useOutsideTrip(() => confirmWithTwitch(path));

  if (usesPassword || (!canUsePasskey && !canUseTwitch)) {
    return <PasswordForm takesFocus={usesPassword} onConfirmed={onConfirmed} />;
  }
  return (
    <div className="grid gap-2.5">
      {passkey.error && <Notice tone="error">{describePasskeyError(passkey.error)}</Notice>}
      {twitch.error && <Notice tone="error">{twitch.error.message}</Notice>}
      {canUsePasskey && (
        <ActionButton
          isPending={passkey.isPending}
          pendingLabel="Esperando la llave..."
          icon={<KeyRound aria-hidden="true" className="size-4.5" />}
          onClick={() => passkey.mutate()}
        >
          Usar llave de acceso
        </ActionButton>
      )}
      {canUseTwitch && (
        <ActionButton
          variant={canUsePasskey ? 'secondary' : 'default'}
          isPending={twitch.isLeaving}
          pendingLabel="Abriendo Twitch..."
          icon={<TwitchIcon className="size-4.5" />}
          onClick={() => twitch.go()}
        >
          Confirmar con Twitch
        </ActionButton>
      )}
      <Button variant="ghost" className="min-h-11 w-full" onClick={() => setUsesPassword(true)}>
        <Lock aria-hidden="true" className="size-4.5" />
        Usar la contraseña
      </Button>
    </div>
  );
}

/** Aparece sola cuando un cambio delicado lo pide (`withIdentity`). */
export function ConfirmIdentity() {
  const question = useIdentityQuestion();
  const cancel = () => question?.cancelled();
  useBackToClose(question !== null, cancel);

  return (
    <Dialog open={question !== null} onOpenChange={isOpen => !isOpen && cancel()}>
      <DialogContent onOpenAutoFocus={focusFirstField}>
        <DialogHeader className="shrink-0">
          <DialogTitle>Confirma que eres tú</DialogTitle>
          <DialogDescription>
            Este cambio es delicado. No te lo volvemos a pedir por 10 minutos.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 phone:p-3.5 short:p-3.5">
          {question && <Ways onConfirmed={question.confirmed} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
