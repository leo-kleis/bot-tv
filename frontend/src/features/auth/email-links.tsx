import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { startConnection } from '@/api/accounts';
import { closeUnknownDevice, verifyEmail } from '@/api/session';
import { ActionButton } from '@/components/action-button';
import { AddPasskeyButton } from '@/components/add-passkey-button';
import { EntryPage } from '@/components/entry-page';
import { Notice } from '@/components/notice';
import { TwitchIcon } from '@/components/twitch-icon';
import { Button } from '@/components/ui/button';
import { useAddPasskey } from '@/hooks/use-add-passkey';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { INLINE_LINK, LINK } from '@/lib/link';
import { describePasskeyError } from '@/lib/passkey-error';
import { ENTRY_PATHS } from '@/lib/paths';

import { enterApp, useLinkKey } from './entry-params';

/** Ya adentro, por primera vez: el canal. Se puede dejar para más tarde. */
function LinkChannelPage() {
  const connect = useOutsideTrip(() => startConnection('broadcaster'));
  const passkey = useAddPasskey();

  let notice: ReactNode = null;
  if (connect.error) notice = <Notice tone="error">{connect.error.message}</Notice>;
  else if (passkey.add.error) {
    notice = <Notice tone="error">{describePasskeyError(passkey.add.error, true)}</Notice>;
  } else if (passkey.add.isSuccess) {
    notice = <Notice tone="success">Llave de acceso agregada. Ya puedes entrar con ella.</Notice>;
  }

  return (
    <EntryPage
      title="Vincula tu canal"
      text="Entra a Twitch con la cuenta de tu canal. Después podrás usarla para entrar aquí."
      notice={notice}
    >
      <div className="grid gap-2.5">
        <ActionButton
          isPending={connect.isLeaving}
          pendingLabel="Abriendo Twitch..."
          icon={<TwitchIcon className="size-4.5" />}
          onClick={() => connect.go()}
        >
          Vincular Twitch
        </ActionButton>
        <AddPasskeyButton passkey={passkey} />
        <Button variant="ghost" className="min-h-11 w-full" onClick={() => enterApp()}>
          Más tarde
        </Button>
      </div>
    </EntryPage>
  );
}

/**
 * Desde el enlace que confirma el correo. Pide un clic: algunos servicios de correo abren los
 * enlaces por su cuenta para revisarlos, y lo gastarían.
 */
export function VerifyEmailPage() {
  const linkKey = useLinkKey();
  const verify = useMutation({ mutationFn: verifyEmail });
  if (verify.data?.account) return <LinkChannelPage />;
  if (verify.isSuccess) {
    return (
      <EntryPage title="Correo confirmado" text="Desde ahora es el de tu cuenta.">
        <a href="/" className={`${LINK} text-center text-body`}>
          Abrir bot-tv
        </a>
      </EntryPage>
    );
  }
  return (
    <EntryPage
      title="Confirma tu correo"
      text="Con esto queda como el correo de tu cuenta."
      notice={verify.error && <Notice tone="error">{verify.error.message}</Notice>}
    >
      {verify.isError ? (
        <p className="text-body-sm text-soft-foreground">
          Para recibir otro enlace,{' '}
          <Link to={ENTRY_PATHS.signIn} className={INLINE_LINK}>
            entra con tu contraseña
          </Link>
          .
        </p>
      ) : (
        <ActionButton
          isPending={verify.isPending}
          pendingLabel="Confirmando..."
          onClick={() => verify.mutate(linkKey)}
        >
          Confirmar
        </ActionButton>
      )}
    </EntryPage>
  );
}

/** Desde el aviso de un equipo nuevo: "No fui yo". */
export function CloseDevicePage() {
  const linkKey = useLinkKey();
  const close = useMutation({ mutationFn: closeUnknownDevice });
  if (close.isSuccess) {
    return (
      <EntryPage
        title="Sesión cerrada"
        text="Ese equipo ya no puede ver tu cuenta. Cambia tu contraseña ahora, por si alguien más la sabe."
      >
        <Link to={ENTRY_PATHS.recover} className={`${LINK} text-center text-body`}>
          Crear una contraseña nueva
        </Link>
      </EntryPage>
    );
  }
  return (
    <EntryPage
      title="¿No fuiste tú?"
      text="Cierra la sesión que se abrió desde el equipo del aviso."
      notice={close.error && <Notice tone="error">{close.error.message}</Notice>}
    >
      <ActionButton
        isPending={close.isPending}
        pendingLabel="Cerrando..."
        onClick={() => close.mutate(linkKey)}
      >
        Cerrar esa sesión
      </ActionButton>
    </EntryPage>
  );
}
