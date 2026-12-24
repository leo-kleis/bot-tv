import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { connectMail, type InstallState, testMail } from '@/api/install';
import { ActionButton } from '@/components/action-button';
import { ConnectGmailForm } from '@/components/connect-gmail';
import { EntryPage } from '@/components/entry-page';
import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { describeGoogleFailure, useGoogleResult, WRONG_APP } from '@/hooks/use-google-result';
import { useOutsideTrip } from '@/hooks/use-outside-trip';
import { INLINE_LINK } from '@/lib/link';

import { type StepProps, useFinishStep } from './steps';

/** Desde dónde salen los correos. La prueba confirma, de paso, el de quien administra. */
export function MailStep({ state, onDone }: StepProps & { state: InstallState }) {
  const result = useGoogleResult();
  const [isReplacing, setIsReplacing] = useState(result === WRONG_APP);
  const trip = useOutsideTrip(connectMail);
  const test = useMutation({ mutationFn: testMail });
  const finish = useFinishStep('mail', onDone);
  const address = isReplacing ? null : state.mail_address;
  const error = trip.error ?? test.error ?? finish.error;
  const failure = describeGoogleFailure(result);
  const clientId = isReplacing ? null : (state.google_client_id ?? null);

  let notice: ReactNode = null;
  if (error) notice = <Notice tone="error">{error.message}</Notice>;
  else if (test.isSuccess) {
    notice = (
      <Notice tone="success">
        Enviamos una prueba a {state.email}. Su enlace confirma tu correo: puedes abrirlo ahora o
        más tarde.
      </Notice>
    );
  } else if (failure) {
    notice = <Notice tone="error">{failure}</Notice>;
  }

  return (
    <EntryPage
      title="Correo"
      text="Desde aquí salen las invitaciones, los avisos y la recuperación de contraseñas. Google solo dejará enviar: la app no puede leer tus correos."
      notice={notice}
    >
      {address ? (
        <>
          <p className="flex flex-wrap items-center gap-x-1.5 text-body-sm">
            <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-success" />
            <span className="font-semibold text-success">Conectada</span>
            <span className="wrap-anywhere">{address}</span>
            <button type="button" className={INLINE_LINK} onClick={() => setIsReplacing(true)}>
              Usar otra
            </button>
          </p>
          <ActionButton
            variant={test.isSuccess ? 'secondary' : 'default'}
            isPending={test.isPending}
            pendingLabel="Enviando..."
            onClick={() => test.mutate()}
          >
            {test.isSuccess ? 'Enviar otra prueba' : 'Enviar una prueba'}
          </ActionButton>
        </>
      ) : (
        <ConnectGmailForm
          redirectUri={state.google_redirect_uri ?? ''}
          clientId={clientId}
          {...(clientId && {
            choice: { label: 'Usar otras claves', onChange: () => setIsReplacing(true) },
          })}
          trip={trip}
        />
      )}
      {address && test.isSuccess ? (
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
